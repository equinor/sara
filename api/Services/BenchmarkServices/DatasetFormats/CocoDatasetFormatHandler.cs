using api.Controllers.Models;
using api.Services.DatasetServices;

namespace api.Services.BenchmarkServices.DatasetFormats;

public class CocoDatasetFormatHandler(IBenchmarkBlobReader blobReader)
    : IBenchmarkDatasetFormatHandler
{
    public virtual string Format => BenchmarkDatasetFormat.Coco;
    public string PredictionsRelativePath => "review/instances_predictions.json";

    public async Task<string?> TryResolveDefaultCoverBlobPathAsync(
        string container,
        string version,
        string split,
        CancellationToken cancellationToken = default
    )
    {
        var gtIndex = await new CocoSplit(container, version, split).ReadAsync(
            blobReader,
            cancellationToken
        );
        if (gtIndex is null || gtIndex.Images.Count == 0)
        {
            return null;
        }

        var image = SelectRepresentativeImage(gtIndex);
        CocoSplit.ValidateMediaPath(blobReader, image.FileName);
        return image.FileName;
    }

    public async Task<BenchmarkImageComparisonDto> GetImageComparisonAsync(
        string container,
        string version,
        string split,
        string runId,
        int imageId,
        CancellationToken cancellationToken = default,
        string? artifactsPrefix = null
    )
    {
        var (gtIndex, image) = await GetRequiredCocoImageAsync(
            container,
            version,
            split,
            imageId,
            cancellationToken
        );

        var prefix = artifactsPrefix ?? $"{version}/benchmark-results/{split}/{runId}";
        var predIndex = await GetCachedCocoIndexAsync(
            container,
            $"{prefix}/{PredictionsRelativePath}",
            cancellationToken
        );
        var perImage = await blobReader.TryGetPerImageAsync(container, prefix, cancellationToken);
        var summary = perImage?.Items.FirstOrDefault(item => item.ImageId == imageId);

        return new BenchmarkImageComparisonDto(
            image.Id,
            image.FileName,
            image.Width,
            image.Height,
            Format,
            perImage?.Columns ?? [],
            summary,
            gtIndex.GetAnnotations(imageId),
            predIndex?.GetAnnotations(imageId) ?? [],
            Reference: null,
            VideoName: image.VideoName,
            FrameIndex: image.FrameIndex
        );
    }

    public async Task<IReadOnlyList<BenchmarkPredictionPointDto>> GetPredictionPointsAsync(
        string container,
        string version,
        string split,
        string runId,
        CancellationToken cancellationToken = default,
        string? artifactsPrefix = null
    )
    {
        var gtIndex = await new CocoSplit(container, version, split).ReadAsync(
            blobReader,
            cancellationToken
        );
        if (gtIndex is null)
        {
            return [];
        }

        var prefix = artifactsPrefix ?? $"{version}/benchmark-results/{split}/{runId}";
        var predIndex = await GetCachedCocoIndexAsync(
            container,
            $"{prefix}/{PredictionsRelativePath}",
            cancellationToken
        );
        if (predIndex is null)
        {
            return [];
        }

        return BenchmarkPredictionMatcher.BuildPredictionPoints(gtIndex, predIndex);
    }

    public async Task<BenchmarkImageFile> GetDatasetImageAsync(
        string container,
        string version,
        string split,
        int imageId,
        CancellationToken cancellationToken = default
    )
    {
        var (_, image) = await GetRequiredCocoImageAsync(
            container,
            version,
            split,
            imageId,
            cancellationToken
        );

        return await new CocoSplit(container, version, split).ReadImageAsync(
            blobReader,
            image.FileName,
            cancellationToken
        );
    }

    public Task<BenchmarkImageFile> GetDatasetReferenceImageAsync(
        string container,
        string version,
        string split,
        int imageId,
        CancellationToken cancellationToken = default
    ) =>
        throw new KeyNotFoundException(
            $"Dataset format '{Format}' does not support reference images."
        );

    private async Task<(BenchmarkCocoIndex Index, CocoImageEntry Image)> GetRequiredCocoImageAsync(
        string container,
        string version,
        string split,
        int imageId,
        CancellationToken cancellationToken
    )
    {
        var gtIndex = await new CocoSplit(container, version, split).ReadAsync(
            blobReader,
            cancellationToken
        ) ?? throw new KeyNotFoundException("Ground-truth COCO annotations not found.");

        if (!gtIndex.Images.TryGetValue(imageId, out var image))
        {
            throw new KeyNotFoundException($"Image {imageId} not found in dataset split.");
        }

        return (gtIndex, image);
    }

    private Task<BenchmarkCocoIndex?> GetCachedCocoIndexAsync(
        string container,
        string blobName,
        CancellationToken cancellationToken
    ) =>
        blobReader.GetCachedIndexAsync(
            "coco",
            container,
            blobName,
            BenchmarkCocoIndex.ParseAsync,
            cancellationToken
        );

    private static CocoImageEntry SelectRepresentativeImage(BenchmarkCocoIndex gtIndex)
    {
        var ordered = gtIndex.Images.Values.OrderBy(image => image.Id);
        return ordered.FirstOrDefault(image => gtIndex.GetAnnotations(image.Id).Count > 0)
            ?? ordered.First();
    }
}
