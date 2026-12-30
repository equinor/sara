using System.Security.Cryptography;
using System.Text.Json.Nodes;
using api.Configurations;
using api.Services.BenchmarkServices;
using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Blobs.Specialized;
using Microsoft.Extensions.Options;

namespace api.Services.DatasetServices;

public class LabellingWriter(
    IBlobStorageService storage,
    IOptions<BenchmarkOptions> options,
    IBenchmarkBlobReader reader
)
{
    public async Task SaveAsync(
        CocoSplit split,
        LabellingChange change,
        string user,
        CancellationToken ct
    )
    {
        var container = storage.GetContainerClient(options.Value.StorageAccount, split.Container);
        var manifest = container.GetBlobClient($"{split.Version}/dataset/manifest.json");
        var labels = container.GetBlobClient(split.AnnotationPath);
        var metadata = await CocoManifest.LoadAsync(reader, split.Container, split.Version, ct);
        if (metadata.Status != "draft")
            throw new DatasetConflictException("Published versions are locked.");
        var original = (await labels.DownloadContentAsync(ct)).Value;
        if (change.Revision != $"{metadata.Revision}:{original.Details.ETag}")
            throw new DatasetConflictException("This media changed. Refresh and try again.");
        var raw = (
            await manifest.DownloadContentAsync(
                new BlobDownloadOptions
                {
                    Conditions = new() { IfMatch = new ETag(metadata.Revision) },
                },
                ct
            )
        ).Value.Content.ToObjectFromJson<JsonObject>()!;
        var path = $"annotations/instances_{split.Split}.json";
        var artifact = raw["artifacts"]?[path]?.AsObject();
        if (
            artifact?["sha256"]?.GetValue<string>() is string hash
            && hash != Digest(original.Content)
        )
            throw new DatasetConflictException(
                "Annotation checksum mismatch. Refresh the dataset before editing."
            );
        using var stream = original.Content.ToStream();
        var index = await split.ReadLabelsAsync(stream, metadata, ct);
        var entry = MediaEntry
            .Group(split.Split, change.Revision, index)
            .FirstOrDefault(e => e.Frames.Any(f => f.Image.Id == change.ImageId))
            ?? throw new KeyNotFoundException("Image not found.");
        var document = original.Content.ToObjectFromJson<JsonObject>()!;
        foreach (var image in document["images"]!.AsArray())
        {
            image!["label_status"] ??= index.Images[image["id"]!.GetValue<int>()].LabelStatus;
        }
        change.Apply(document, entry, user);
        var content = BinaryData.FromObjectAsJson(document);
        UpdateManifest(raw, split.Split, path, content, document, index);
        await CommitAsync(
            manifest,
            new ETag(metadata.Revision),
            BinaryData.FromObjectAsJson(raw),
            labels,
            original,
            content,
            ct
        );
    }

    private static void UpdateManifest(
        JsonObject raw,
        string split,
        string path,
        BinaryData content,
        JsonObject document,
        BenchmarkServices.DatasetFormats.BenchmarkCocoIndex index
    )
    {
        raw["artifacts"] ??= new JsonObject();
        raw["artifacts"]![path] = new JsonObject
        {
            ["bytes"] = content.ToMemory().Length,
            ["sha256"] = Digest(content),
        };
        var info = raw["splits"]![split]!;
        var counts = (info["counts"] ?? info).AsObject();
        var statuses = document["images"]!
            .AsArray()
            .Select(i => i!["label_status"]!.GetValue<string>())
            .ToArray();
        counts["reviewed"] = statuses.Count(s => s == "reviewed");
        counts["in_progress"] = statuses.Count(s => s == "in_progress");
        counts["unlabelled"] = statuses.Count(s => s == "unlabelled");
        var negativeKey = counts.ContainsKey("negative_images")
            ? "negative_images"
            : "confirmed_negative_images";
        counts[negativeKey] = document["images"]!
            .AsArray()
            .Count(i =>
                index.GetAnnotations(i!["id"]!.GetValue<int>()).Count == 0
                && (
                    i["confirmed_negative"]?.GetValue<bool>() == true
                    || i["label_status"]?.GetValue<string>() == "reviewed"
                )
            );
    }

    private static string Digest(BinaryData data) =>
        Convert.ToHexStringLower(SHA256.HashData(data.ToMemory().Span));

    private static BlobUploadOptions Match(ETag etag, string? lease = null) =>
        new()
        {
            Conditions = new() { IfMatch = etag, LeaseId = lease },
            HttpHeaders = new() { ContentType = "application/json" },
        };

    private static async Task CommitAsync(
        BlobClient manifest,
        ETag revision,
        BinaryData updated,
        BlobClient labels,
        BlobDownloadResult original,
        BinaryData content,
        CancellationToken ct
    )
    {
        var lease = manifest.GetBlobLeaseClient();
        await lease.AcquireAsync(
            TimeSpan.FromSeconds(60),
            new BlobRequestConditions { IfMatch = revision },
            ct
        );
        try
        {
            var written = await labels.UploadAsync(
                content,
                Match(original.Details.ETag),
                CancellationToken.None
            );
            try
            {
                await manifest.UploadAsync(
                    updated,
                    Match(revision, lease.LeaseId),
                    CancellationToken.None
                );
            }
            catch
            {
                var current = (await manifest.DownloadContentAsync()).Value;
                if (current.Content.ToMemory().Span.SequenceEqual(updated.ToMemory().Span))
                    return;
                if (current.Details.ETag == revision)
                    await labels.UploadAsync(original.Content, Match(written.Value.ETag));
                throw;
            }
        }
        finally
        {
            await lease.ReleaseAsync();
        }
    }
}
