using System.Collections.Concurrent;
using System.Security.Cryptography;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using MetadataExtractor;
using MetadataExtractor.Formats.Jpeg;
using MetadataExtractor.Formats.Png;
using MetadataExtractor.Formats.WebP;

namespace api.Services.DatasetServices;

internal record DraftMedia(int Width, int Height, ParentImage? Parent)
{
    public static async Task<IReadOnlyDictionary<string, DraftMedia>> ResolveAsync(
        BlobContainerClient container,
        IEnumerable<BlobItem> files,
        DatasetParent parent,
        bool copyLabels,
        CancellationToken ct
    )
    {
        var images = new ConcurrentDictionary<string, DraftMedia>();
        await Parallel.ForEachAsync(
            files,
            new ParallelOptions { MaxDegreeOfParallelism = 12, CancellationToken = ct },
            async (file, token) =>
            {
                var client = container.GetBlobClient(file.Name);
                var original = copyLabels ? parent.Images.GetValueOrDefault(file.Name) : null;
                if (original != null)
                {
                    await VerifyMediaAsync(client, file, original, token);
                    images[file.Name] = new DraftMedia(
                        original.Image["width"]!.GetValue<int>(),
                        original.Image["height"]!.GetValue<int>(),
                        original
                    );
                }
                else
                    images[file.Name] = await ReadDimensionsAsync(client, file, token);
            }
        );
        return images;
    }

    private static async Task VerifyMediaAsync(
        BlobClient client,
        BlobItem file,
        ParentImage original,
        CancellationToken ct
    )
    {
        var artifact = original.Artifact;
        if (
            artifact?["etag"]?.GetValue<string>() is string etag
            && etag == file.Properties.ETag.ToString()
        )
            return;
        var conditions = new BlobRequestConditions { IfMatch = file.Properties.ETag };
        if (
            artifact?["version_id"]?.GetValue<string>() is string version
            && (await client.GetPropertiesAsync(conditions, ct)).Value.VersionId == version
        )
            return;
        if (artifact?["sha256"]?.GetValue<string>() is string checksum)
        {
            var response = await client.DownloadStreamingAsync(
                new BlobDownloadOptions { Conditions = conditions },
                ct
            );
            await using var stream = response.Value.Content;
            if (Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, ct)) == checksum)
                return;
        }
        throw new InvalidOperationException(
            $"Cannot verify the parent labels against {file.Name}. Exclude this source or create without annotations."
        );
    }

    private static async Task<DraftMedia> ReadDimensionsAsync(
        BlobClient client,
        BlobItem file,
        CancellationToken ct
    )
    {
        var options = new BlobOpenReadOptions(false)
        {
            BufferSize = 32768,
            Conditions = new BlobRequestConditions { IfMatch = file.Properties.ETag },
        };
        await using var stream = await client.OpenReadAsync(options, ct);
        try
        {
            foreach (var section in ImageMetadataReader.ReadMetadata(stream))
            {
                if (section is JpegDirectory jpeg)
                    return new(jpeg.GetImageWidth(), jpeg.GetImageHeight(), null);
                if (section is PngDirectory png && png.ContainsTag(PngDirectory.TagImageWidth))
                    return new(
                        png.GetInt32(PngDirectory.TagImageWidth),
                        png.GetInt32(PngDirectory.TagImageHeight),
                        null
                    );
                if (section is WebPDirectory webp)
                    return new(
                        webp.GetInt32(WebPDirectory.TagImageWidth),
                        webp.GetInt32(WebPDirectory.TagImageHeight),
                        null
                    );
            }
        }
        catch (Exception e) when (e is ImageProcessingException or MetadataException or IOException)
        {
            throw new InvalidOperationException($"Invalid image: {file.Name}.", e);
        }
        throw new InvalidOperationException($"No image dimensions for {file.Name}.");
    }
}
