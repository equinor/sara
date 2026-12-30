using api.Database.Models;
using Azure;
using Azure.Core;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Sas;

namespace api.Services;

public record BlobPage(IReadOnlyList<string> Names, string? ContinuationToken);

public interface IBlobStorageService
{
    BlobContainerClient GetContainerClient(string account, string container);
    Task<string> GetETagAsync(BlobStorageLocation location, CancellationToken cancellationToken);
    Task<BlobPage> ListBlobNamesAsync(
        BlobStorageLocation prefix,
        string? continuationToken,
        CancellationToken cancellationToken
    );
    Task<MemoryStream> DownloadBlobAsync(BlobStorageLocation location, string? versionId = null);
    Task UploadBlobAsync(BlobStorageLocation destination, Stream content, string contentType);
    Task DeleteBlobAsync(
        BlobStorageLocation location,
        CancellationToken cancellationToken = default
    );
    Task CopyBlobAsync(BlobStorageLocation source, BlobStorageLocation destination);
    Task<Uri?> TryCreateReadSasUriAsync(
        BlobStorageLocation location,
        string? contentDisposition = null,
        string? contentType = null
    );
    Task<bool> ExistsAsync(BlobStorageLocation location);
    Task<IReadOnlyList<string>> ListChildPrefixesAsync(
        string storageAccount,
        string containerName,
        string prefix = "",
        CancellationToken cancellationToken = default
    );
}

public class BlobStorageService(
    TokenCredential credential,
    IConfiguration configuration,
    IUserDelegationKeyProvider userDelegationKeyProvider,
    ILogger<BlobStorageService> logger
) : IBlobStorageService
{
    /// How long a generated read SAS stays valid. The delegation key that signs
    /// it must outlive this; see UserDelegationKeyProvider.
    public static readonly TimeSpan SasLifetime = TimeSpan.FromHours(1);

    public BlobContainerClient GetContainerClient(string account, string container) =>
        CreateBlobServiceClient(account).GetBlobContainerClient(container);

    public async Task<string> GetETagAsync(
        BlobStorageLocation location,
        CancellationToken cancellationToken
    )
    {
        var properties = await GetValidatedBlobClient(location)
            .GetPropertiesAsync(cancellationToken: cancellationToken);
        return properties.Value.ETag.ToString();
    }

    public async Task<BlobPage> ListBlobNamesAsync(
        BlobStorageLocation prefix,
        string? continuationToken,
        CancellationToken cancellationToken
    )
    {
        var container = GetContainerClient(prefix.StorageAccount, prefix.BlobContainer);
        var blobs = container.GetBlobsAsync(
            BlobTraits.None,
            BlobStates.None,
            prefix.BlobName,
            cancellationToken
        );
        await foreach (var page in blobs.AsPages(continuationToken, 100))
        {
            return new BlobPage(
                page.Values.Select(blob => blob.Name).ToArray(),
                page.ContinuationToken
            );
        }
        return new BlobPage([], null);
    }

    public async Task<MemoryStream> DownloadBlobAsync(
        BlobStorageLocation location,
        string? versionId = null
    )
    {
        var blobClient = GetValidatedBlobClient(location);
        if (versionId is not null)
            blobClient = blobClient.WithVersion(versionId);

        var stream = new MemoryStream();
        await blobClient.DownloadToAsync(stream);
        stream.Position = 0;
        return stream;
    }

    public async Task UploadBlobAsync(
        BlobStorageLocation destination,
        Stream content,
        string contentType
    )
    {
        var blobClient = GetValidatedBlobClient(destination);

        content.Position = 0;
        await blobClient.UploadAsync(
            content,
            new BlobUploadOptions
            {
                HttpHeaders = new BlobHttpHeaders { ContentType = contentType },
            }
        );
    }

    public async Task DeleteBlobAsync(
        BlobStorageLocation location,
        CancellationToken cancellationToken = default
    )
    {
        var blobClient = GetValidatedBlobClient(location);
        await blobClient.DeleteIfExistsAsync(cancellationToken: cancellationToken);
    }

    private BlobClient GetValidatedBlobClient(BlobStorageLocation location)
    {
        if (string.IsNullOrWhiteSpace(location.StorageAccount))
            throw new InvalidOperationException("BlobStorageLocation.StorageAccount is empty.");

        if (string.IsNullOrWhiteSpace(location.BlobContainer))
            throw new InvalidOperationException(
                $"BlobStorageLocation.BlobContainer is empty for storage account '{location.StorageAccount}'."
            );

        if (string.IsNullOrWhiteSpace(location.BlobName))
            throw new InvalidOperationException(
                $"BlobStorageLocation.BlobName is empty for storage account '{location.StorageAccount}/{location.BlobContainer}'."
            );

        return GetContainerClient(location.StorageAccount, location.BlobContainer)
            .GetBlobClient(location.BlobName);
    }

    public async Task CopyBlobAsync(BlobStorageLocation source, BlobStorageLocation destination)
    {
        using var sourceStream = await DownloadBlobAsync(source);
        await UploadBlobAsync(destination, sourceStream, "application/octet-stream");
    }

    public async Task<bool> ExistsAsync(BlobStorageLocation location)
    {
        if (
            string.IsNullOrWhiteSpace(location.StorageAccount)
            || string.IsNullOrWhiteSpace(location.BlobContainer)
            || string.IsNullOrWhiteSpace(location.BlobName)
        )
        {
            return false;
        }

        var serviceClient = CreateBlobServiceClient(location.StorageAccount);
        var containerClient = serviceClient.GetBlobContainerClient(location.BlobContainer);

        var blobClient = containerClient.GetBlobClient(location.BlobName);
        var response = await blobClient.ExistsAsync();
        return response.Value;
    }

    public async Task<IReadOnlyList<string>> ListChildPrefixesAsync(
        string storageAccount,
        string containerName,
        string prefix = "",
        CancellationToken cancellationToken = default
    )
    {
        if (string.IsNullOrWhiteSpace(storageAccount) || string.IsNullOrWhiteSpace(containerName))
        {
            return [];
        }

        var serviceClient = CreateBlobServiceClient(storageAccount);
        var containerClient = serviceClient.GetBlobContainerClient(containerName);
        var normalizedPrefix = string.IsNullOrEmpty(prefix) ? null : prefix;
        var results = new List<string>();

        await foreach (
            var item in containerClient.GetBlobsByHierarchyAsync(
                traits: BlobTraits.None,
                states: BlobStates.None,
                delimiter: "/",
                prefix: normalizedPrefix,
                cancellationToken: cancellationToken
            )
        )
        {
            if (!item.IsPrefix || string.IsNullOrEmpty(item.Prefix))
            {
                continue;
            }

            var child = item.Prefix[prefix.Length..].TrimEnd('/');
            if (!string.IsNullOrEmpty(child))
            {
                results.Add(child);
            }
        }

        return results;
    }

    private BlobServiceClient CreateBlobServiceClient(string accountName)
    {
        // Per-account connection string override (e.g. for Azurite in local dev).
        // Config key: BlobStorage:{accountName}:ConnectionString
        var connectionString = configuration[$"BlobStorage:{accountName}:ConnectionString"];
        if (!string.IsNullOrEmpty(connectionString))
        {
            return new BlobServiceClient(connectionString);
        }

        return new BlobServiceClient(
            new Uri($"https://{accountName}.blob.core.windows.net"),
            credential
        );
    }

    /// Returns null when no SAS can be produced. Historical records can point at
    /// storage accounts that were renamed, deleted, or belong to another environment.
    public async Task<Uri?> TryCreateReadSasUriAsync(
        BlobStorageLocation location,
        string? contentDisposition = null,
        string? contentType = null
    )
    {
        try
        {
            return await CreateReadSasUriAsync(location, contentDisposition, contentType);
        }
        // AggregateException because the SDK's retry policy wraps the others.
        catch (Exception e)
            when (e
                    is RequestFailedException
                        or UserDelegationKeyUnavailableException
                        or HttpRequestException
                        or AggregateException
            )
        {
            logger.LogWarning(
                e,
                "Could not create read SAS for blob {StorageAccount}/{BlobContainer}/{BlobName}; "
                    + "returning no download link for it.",
                location.StorageAccount,
                location.BlobContainer,
                location.BlobName
            );
            return null;
        }
    }

    private async Task<Uri> CreateReadSasUriAsync(
        BlobStorageLocation location,
        string? contentDisposition,
        string? contentType
    )
    {
        var serviceClient = CreateBlobServiceClient(location.StorageAccount);

        var expiryTime = DateTimeOffset.UtcNow.Add(SasLifetime);

        var blobClient = serviceClient
            .GetBlobContainerClient(location.BlobContainer)
            .GetBlobClient(location.BlobName);

        BlobSasBuilder sasBuilder = new()
        {
            BlobContainerName = location.BlobContainer,
            BlobName = location.BlobName,
            Resource = "b",
            StartsOn = DateTimeOffset.UtcNow,
            ExpiresOn = expiryTime,
            ContentDisposition = contentDisposition,
            ContentType = contentType,
        };

        sasBuilder.SetPermissions(BlobSasPermissions.Read);

        // Shared-key clients (e.g. Azurite in local orchestration) cannot request
        // a user-delegation key — that is an Azure AD-only operation. Sign a
        // service SAS instead; this also builds the correct emulator endpoint URL.
        // CanGenerateSasUri is only true for shared-key clients, so deployed
        // (TokenCredential) environments keep the user-delegation path below.
        if (blobClient.CanGenerateSasUri)
            return blobClient.GenerateSasUri(sasBuilder);

        // The delegation key is account-wide, so it is cached and shared across
        // every blob rather than fetched per SAS.
        var userDelegationKey = await userDelegationKeyProvider.GetAsync(
            serviceClient,
            location.StorageAccount,
            SasLifetime
        );

        var sas = sasBuilder
            .ToSasQueryParameters(userDelegationKey, location.StorageAccount)
            .ToString();
        return new Uri(
            $"https://{location.StorageAccount}.blob.core.windows.net/{location.BlobContainer}/{location.BlobName}?{sas}"
        );
    }
}
