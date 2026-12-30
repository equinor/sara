using System.Security.Cryptography;
using System.Text.Json.Nodes;
using api.Services.BenchmarkServices;
using Azure.Storage.Blobs;

namespace api.Services.DatasetServices;

internal record ParentImage(
    string Split,
    JsonObject Image,
    JsonNode[] Annotations,
    JsonNode? Artifact
);

internal sealed class DatasetParent
{
    public Dictionary<string, ParentImage> Images { get; } = [];
    public JsonArray Categories { get; private set; } = [];
    public List<string> Revisions { get; } = [];

    public static async Task<DatasetParent> ReadAsync(
        BlobContainerClient container,
        IBenchmarkBlobReader reader,
        string? version,
        CancellationToken ct
    )
    {
        var parent = new DatasetParent();
        if (version is null)
            return parent;
        BenchmarkWorkflowMapper.ValidateSegment(version, nameof(version));
        var manifest = await CocoManifest.LoadAsync(reader, container.Name, version, ct);
        var raw = await reader.DownloadJsonAsync<JsonObject>(
            container.Name,
            $"{version}/dataset/manifest.json",
            ct
        );
        parent.Revisions.Add(manifest.Revision);
        foreach (var split in manifest.Splits)
        {
            BenchmarkWorkflowMapper.ValidateSegment(split, nameof(split));
            var source = new CocoSplit(container.Name, version, split);
            var response = await container
                .GetBlobClient(source.AnnotationPath)
                .DownloadContentAsync(ct);
            var data = response.Value.Content;
            var hash = Convert.ToHexStringLower(SHA256.HashData(data.ToMemory().Span));
            parent.Revisions.Add(hash);
            var artifacts = raw?["artifacts"];
            if (
                artifacts?[$"annotations/instances_{split}.json"]?["sha256"]?.GetValue<string>()
                    is string expected
                && hash != expected
            )
                throw new InvalidOperationException(
                    $"Annotation checksum mismatch in {version}/{split}."
                );
            using var stream = data.ToStream();
            var index = await source.ReadLabelsAsync(stream, manifest, ct);
            var document = JsonNode.Parse(data.ToMemory().Span)!.AsObject();
            var categories = document["categories"]?.AsArray() ?? [];
            if (parent.Categories.Count > 0 && !JsonNode.DeepEquals(categories, parent.Categories))
                throw new InvalidOperationException(
                    "The parent has incompatible categories across splits."
                );
            parent.Categories = categories;
            var annotations = (document["annotations"]?.AsArray() ?? [])
                .OfType<JsonObject>()
                .ToLookup(a => a["image_id"]!.GetValue<int>());
            foreach (var image in document["images"]!.AsArray().OfType<JsonObject>())
            {
                var entry = index.Images[image["id"]!.GetValue<int>()];
                image["label_status"] = entry.LabelStatus;
                var item = new ParentImage(
                    split,
                    image,
                    annotations[entry.Id].ToArray(),
                    artifacts?[entry.FileName]
                );
                if (!parent.Images.TryAdd(entry.FileName, item))
                    throw new InvalidOperationException(
                        $"Duplicate media in {version}: {entry.FileName}."
                    );
            }
        }
        return parent;
    }
}
