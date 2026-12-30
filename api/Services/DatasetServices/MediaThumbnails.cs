using api.Services.BenchmarkServices;
using SkiaSharp;

namespace api.Services.DatasetServices;

public class MediaThumbnails(IBenchmarkBlobReader reader, IBenchmarkIndexCache cache)
{
    private static readonly SemaphoreSlim Decoders = new(3);

    public async Task<byte[]> GetAsync(CocoSplit split, int imageId, CancellationToken ct)
    {
        var manifest = await CocoManifest.LoadAsync(reader, split.Container, split.Version, ct);
        var index = await split.ReadAsync(reader, ct, manifest);
        var image = index?.Images.GetValueOrDefault(imageId)
            ?? throw new KeyNotFoundException("Thumbnail missing.");
        CocoSplit.ValidateMediaPath(reader, image.FileName);
        var revision = manifest.MediaVersion(image.FileName)
            ?? await reader.GetRevisionAsync(split.Container, image.FileName, ct);
        var key =
            $"preview:{split.Container}/{split.Version}/{image.FileName}:{manifest.Revision}:{revision}";
        return await cache.GetOrLoadAsync<byte[]>(
            key,
            async token =>
            {
                await Decoders.WaitAsync(token);
                try
                {
                    var original = await split.ReadImageAsync(reader, image.FileName, token);
                    var bytes = Resize(original.Content);
                    return new CachedBenchmarkPayload<byte[]>(bytes, bytes.Length);
                }
                finally
                {
                    Decoders.Release();
                }
            },
            ct
        ) ?? throw new KeyNotFoundException("Thumbnail unavailable.");
    }

    internal static byte[] Resize(byte[] bytes)
    {
        using var codec = SKCodec.Create(new SKMemoryStream(bytes))
            ?? throw new ArgumentException("Unsupported image.");
        var info = codec.Info;
        if ((long)info.Width * info.Height > 40000000)
            throw new ArgumentException("Image too large for preview.");
        var scale = Math.Min(1, Math.Min(192f / info.Width, 128f / info.Height));
        var size = codec.GetScaledDimensions(scale);
        using var source = SKBitmap.Decode(codec, new SKImageInfo(size.Width, size.Height))
            ?? throw new ArgumentException("Invalid image.");
        using var small = source.Resize(
            new SKImageInfo(
                Math.Max(1, (int)(info.Width * scale)),
                Math.Max(1, (int)(info.Height * scale))
            ),
            new SKSamplingOptions(SKFilterMode.Linear)
        );
        using var jpeg = small.Encode(SKEncodedImageFormat.Jpeg, 80);
        return jpeg.ToArray();
    }
}
