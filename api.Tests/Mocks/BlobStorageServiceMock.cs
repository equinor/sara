using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using api.Database.Models;
using api.Services;
using Azure;

namespace Api.Test.Mocks;

public class BlobStorageServiceMock : IBlobStorageService
{
    public Azure.Storage.Blobs.BlobContainerClient GetContainerClient(
        string account,
        string container
    ) => throw new NotSupportedException();

    public bool BlobExists { get; set; } = true;
    public string BlobContent { get; set; } = "";
    public bool DownloadNotFound { get; set; }

    public Task<string> GetETagAsync(
        BlobStorageLocation location,
        CancellationToken cancellationToken
    ) => Task.FromResult("mock");

    public Task<BlobPage> ListBlobNamesAsync(
        BlobStorageLocation prefix,
        string? continuationToken,
        CancellationToken cancellationToken
    ) => Task.FromResult(new BlobPage([], null));

    public Task<MemoryStream> DownloadBlobAsync(
        BlobStorageLocation location,
        string? versionId = null
    )
    {
        if (DownloadNotFound)
            throw new RequestFailedException(404, "The specified blob does not exist.");
        return Task.FromResult(new MemoryStream(Encoding.UTF8.GetBytes(BlobContent)));
    }

    public async Task UploadBlobAsync(
        BlobStorageLocation destination,
        Stream content,
        string contentType
    )
    {
        await Task.CompletedTask;
    }

    public Task DeleteBlobAsync(
        BlobStorageLocation location,
        CancellationToken cancellationToken = default
    ) => Task.CompletedTask;

    public async Task CopyBlobAsync(BlobStorageLocation source, BlobStorageLocation destination)
    {
        using var sourceStream = await DownloadBlobAsync(source);
        await UploadBlobAsync(destination, sourceStream, "application/octet-stream");
    }

    public async Task<Uri?> TryCreateReadSasUriAsync(
        BlobStorageLocation location,
        string? contentDisposition = null,
        string? contentType = null
    )
    {
        var mockSAS = "blablablablablabla";
        if (contentDisposition is not null)
            mockSAS += $"&rscd={Uri.EscapeDataString(contentDisposition)}";
        if (contentType is not null)
            mockSAS += $"&rsct={Uri.EscapeDataString(contentType)}";
        return new Uri(
            $"https://{location.StorageAccount}.blob.core.windows.net/{location.BlobContainer}/{location.BlobName}?{mockSAS}"
        );
    }

    public async Task<bool> ExistsAsync(BlobStorageLocation location)
    {
        await Task.CompletedTask;
        return BlobExists;
    }

    public Task<IReadOnlyList<string>> ListChildPrefixesAsync(
        string storageAccount,
        string containerName,
        string prefix = "",
        CancellationToken cancellationToken = default
    ) => Task.FromResult<IReadOnlyList<string>>([]);
}
