using System.Globalization;
using System.Text.Json.Nodes;
using api.Services.BenchmarkServices;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;

namespace api.Services.DatasetServices;

internal record SourceGroup(string Name, bool Video, BlobItem[] Images, int FirstFrame = 0);

internal static class DatasetSources
{
    private static readonly StringComparer FrameOrder = StringComparer.Create(
        CultureInfo.InvariantCulture,
        CompareOptions.NumericOrdering
    );

    public static async Task<List<SourceGroup>> ListAsync(
        BlobContainerClient container,
        IBenchmarkBlobReader reader,
        CancellationToken ct
    )
    {
        var groups = new List<SourceGroup>();
        var videos = new Dictionary<string, SourceGroup>();
        await foreach (
            var blob in container.GetBlobsAsync(
                BlobTraits.None,
                BlobStates.None,
                "raw-source-data/",
                ct
            )
        )
        {
            if (blob.Name.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase))
                videos[blob.Name] = new SourceGroup(blob.Name, true, []);
            else if (IsImage(reader, blob.Name))
                groups.Add(new SourceGroup(blob.Name, false, [blob]));
        }

        var processed = new List<BlobItem>();
        await foreach (
            var blob in container.GetBlobsAsync(
                BlobTraits.None,
                BlobStates.None,
                "processed-source-data/",
                ct
            )
        )
            processed.Add(blob);

        var frames = processed
            .Where(b => IsImage(reader, b.Name))
            .ToLookup(b => Path.GetDirectoryName(b.Name));
        foreach (
            var metadata in processed.Where(b =>
                b.Name.EndsWith("/processing.json", StringComparison.Ordinal)
            )
        )
        {
            var info = await reader.DownloadJsonAsync<JsonObject>(
                container.Name,
                metadata.Name,
                ct
            );
            if (
                info?["source"]?.GetValue<string>() is not string source
                || !videos.ContainsKey(source)
            )
                continue;
            var directory = Path.GetDirectoryName(metadata.Name);
            var sequence = frames[$"{directory}/frames"].OrderBy(b => b.Name, FrameOrder).ToArray();
            if (info["frame_count"]?.GetValue<int>() is int count && count != sequence.Length)
                continue;
            videos[source] = new SourceGroup(
                source,
                true,
                sequence,
                info["original_first_frame"]?.GetValue<int>() ?? 0
            );
        }
        groups.AddRange(videos.Values);
        return groups;
    }

    private static bool IsImage(IBenchmarkBlobReader reader, string name) =>
        reader.ContentTypeForImage(name).StartsWith("image/", StringComparison.Ordinal);
}
