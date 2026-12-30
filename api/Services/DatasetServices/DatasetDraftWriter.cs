using System.Security.Cryptography;
using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;

namespace api.Services.DatasetServices;

internal static class DatasetDraftWriter
{
    public static async Task SaveAsync(
        DraftCatalog catalog,
        string datasetId,
        CreateDatasetDraft request,
        string? author,
        Dictionary<string, DraftSplit> splits,
        List<BlobItem> files,
        CancellationToken ct
    )
    {
        var artifacts = files.ToDictionary(
            f => f.Name,
            f =>
                (object)
                    new { etag = f.Properties.ETag.ToString(), bytes = f.Properties.ContentLength }
        );
        var summaries = new Dictionary<string, object>();
        var uploads = new Dictionary<string, BinaryData>();
        foreach (var (name, split) in splits)
        {
            var path = $"annotations/instances_{name}.json";
            var content = split.Serialize(catalog.Parent.Categories);
            var sha256 = Convert.ToHexStringLower(SHA256.HashData(content.ToMemory().Span));
            uploads.Add(path, content);
            artifacts.Add(path, new { sha256, bytes = content.ToMemory().Length });
            summaries.Add(name, new { annotations = path, counts = split.Counts() });
        }
        var manifest = BinaryData.FromObjectAsJson(
            new
            {
                schema_version = 2,
                dataset_id = datasetId,
                version = request.Version,
                status = "draft",
                media_root = "container",
                description = request.Description?.Trim(),
                parent_version = request.ParentVersion,
                created_at = DateTimeOffset.UtcNow,
                created_by = author,
                splits = summaries,
                artifacts,
            }
        );
        await CommitAsync(catalog.Container, request.Version, uploads, manifest, ct);
    }

    private static async Task CommitAsync(
        BlobContainerClient container,
        string version,
        Dictionary<string, BinaryData> annotations,
        BinaryData manifest,
        CancellationToken ct
    )
    {
        BlobClient Blob(string path) => container.GetBlobClient($"{version}/dataset/{path}");
        var options = new BlobUploadOptions
        {
            Conditions = new BlobRequestConditions { IfNoneMatch = ETag.All },
            HttpHeaders = new BlobHttpHeaders { ContentType = "application/json" },
        };
        var reservation = Blob(".creating");
        var lease = await reservation.UploadAsync(BinaryData.FromString("{}"), options, ct);
        var written = new Dictionary<BlobClient, ETag>();
        try
        {
            if (await Blob("manifest.json").ExistsAsync(ct))
                throw new DatasetConflictException("This version already exists.");
            foreach (var (path, data) in annotations)
            {
                var blob = Blob(path);
                var result = await blob.UploadAsync(data, options, ct);
                written.Add(blob, result.Value.ETag);
            }
            await Blob("manifest.json").UploadAsync(manifest, options, ct);
        }
        catch
        {
            if (!await Blob("manifest.json").ExistsAsync())
                foreach (var (blob, etag) in written)
                    await blob.DeleteIfExistsAsync(
                        conditions: new BlobRequestConditions { IfMatch = etag }
                    );
            throw;
        }
        finally
        {
            await reservation.DeleteIfExistsAsync(
                conditions: new BlobRequestConditions { IfMatch = lease.Value.ETag }
            );
        }
    }
}
