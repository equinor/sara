using System.Security.Cryptography;
using api.Services.BenchmarkServices;
using api.Services.BenchmarkServices.DatasetFormats;
using Azure;

namespace api.Services.DatasetServices;

public record CocoSplit(string Container, string Version, string Split)
{
    private string LabelPath => $"annotations/instances_{Split}.json";
    public string AnnotationPath => $"{Version}/dataset/{LabelPath}";

    public async Task<BenchmarkCocoIndex?> ReadAsync(
        IBenchmarkBlobReader reader,
        CancellationToken ct,
        CocoManifest? manifest = null,
        string? revision = null
    )
    {
        try
        {
            revision ??= await reader.GetRevisionAsync(Container, AnnotationPath, ct);
            manifest ??= await CocoManifest.LoadAsync(reader, Container, Version, ct);
            return await reader.GetCachedIndexAsync(
                $"coco:{revision}:{manifest.Revision}",
                Container,
                AnnotationPath,
                (stream, token) => ReadLabelsAsync(stream, manifest, token),
                ct
            );
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            return null;
        }
    }

    internal async Task<BenchmarkCocoIndex> ReadLabelsAsync(
        Stream stream,
        CocoManifest manifest,
        CancellationToken ct
    )
    {
        var imported = manifest.Imports.GetValueOrDefault(Split);
        if (manifest.ChecksumPinned || imported != null)
        {
            var digest = Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, ct));
            stream.Position = 0;
            if (manifest.ChecksumPinned && manifest.Pins.GetValueOrDefault(LabelPath) != digest)
                throw new InvalidOperationException("Published annotation checksum mismatch.");
            if (digest != imported?.Digest)
                imported = null;
        }
        return await BenchmarkCocoIndex.ParseLabelsAsync(stream, imported, ct);
    }

    public static void ValidateMediaPath(IBenchmarkBlobReader reader, string fileName)
    {
        reader.ValidateRelativeImagePath(fileName);
        if (
            !fileName.StartsWith("raw-source-data/", StringComparison.Ordinal)
            && !fileName.StartsWith("processed-source-data/", StringComparison.Ordinal)
        )
            throw new ArgumentException(
                "Expected a path under raw-source-data/ or processed-source-data/."
            );
    }

    public async Task<BenchmarkImageFile> ReadImageAsync(
        IBenchmarkBlobReader reader,
        string fileName,
        CancellationToken ct
    )
    {
        ValidateMediaPath(reader, fileName);
        var manifest = await CocoManifest.LoadAsync(reader, Container, Version, ct);
        var image = await reader.DownloadDatasetImageFileAsync(
            Container,
            fileName,
            fileName,
            manifest.MediaVersion(fileName)
        );
        if (
            manifest.ChecksumPinned
            && manifest.Pins.GetValueOrDefault(fileName)
                != Convert.ToHexStringLower(SHA256.HashData(image.Content))
        )
            throw new InvalidOperationException("Published media checksum mismatch.");
        return image;
    }
}
