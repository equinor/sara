using api.Configurations;
using api.Services.BenchmarkServices;
using api.Services.BenchmarkServices.DatasetFormats;
using Microsoft.Extensions.Options;

namespace api.Services.DatasetServices;

public record DatasetVersion(
    string Status,
    string[] Splits,
    string Split,
    string Revision,
    int ReviewedImages,
    int TotalImages
);

public class DatasetViewerService(
    IOptions<BenchmarkOptions> options,
    IBenchmarkBlobReader reader,
    IBlobStorageService storage
)
{
    public async Task<DatasetVersion> GetVersionAsync(
        string datasetId,
        string version,
        string? split,
        CancellationToken ct
    )
    {
        var definition = options.Value.ResolveDefinition(datasetId);
        BenchmarkWorkflowMapper.ValidateSegment(version, nameof(version));
        var container = await ResolveContainerAsync(definition, ct);
        var manifest = await CocoManifest.LoadAsync(reader, container, version, ct);
        split ??= manifest.Splits.Contains(definition.DefaultSplit)
            ? definition.DefaultSplit
            : manifest.Splits.FirstOrDefault();
        if (split is null || !manifest.Splits.Contains(split))
            throw new KeyNotFoundException("Split not found in the dataset manifest.");
        BenchmarkWorkflowMapper.ValidateSegment(split, nameof(split));
        var source = new CocoSplit(container, version, split);
        var annotationRevision = await reader.GetRevisionAsync(
            container,
            source.AnnotationPath,
            ct
        );
        var labels = await source.ReadAsync(reader, ct, manifest, annotationRevision)
            ?? throw new KeyNotFoundException("Annotations not found.");
        return new DatasetVersion(
            manifest.Status,
            manifest.Splits,
            split,
            $"{manifest.Revision}:{annotationRevision}",
            labels.Images.Values.Count(image => image.LabelStatus == "reviewed"),
            labels.Images.Count
        );
    }

    internal Task<string> ResolveContainerAsync(string datasetId, CancellationToken ct) =>
        ResolveContainerAsync(options.Value.ResolveDefinition(datasetId), ct);

    internal async Task<string> ResolveContainerAsync(
        BenchmarkDefinition definition,
        CancellationToken ct
    )
    {
        var schema = await reader.GetRequiredDatasetSchemaAsync(definition.Container, ct);
        if (schema.Format is not (BenchmarkDatasetFormat.Coco or BenchmarkDatasetFormat.Kwcoco))
            throw new ArgumentException("Labelling supports COCO and kwCOCO datasets.");
        return definition.Container;
    }

    public async Task<object> GetSummaryAsync(
        string datasetId,
        string version,
        CancellationToken ct
    )
    {
        BenchmarkWorkflowMapper.ValidateSegment(version, nameof(version));
        var container = await ResolveContainerAsync(options.Value.ResolveDefinition(datasetId), ct);
        var manifest = await CocoManifest.LoadAsync(reader, container, version, ct);
        var splits = new List<object>();
        foreach (var name in manifest.Splits)
        {
            BenchmarkWorkflowMapper.ValidateSegment(name, nameof(name));
            var index = await GetIndexAsync(new CocoSplit(container, version, name), ct);
            var images = index.Images.Values;
            splits.Add(
                new
                {
                    name,
                    images = index.Images.Count,
                    annotations = index.AnnotationsByImage.Values.Sum(list => list.Count),
                    reviewed = images.Count(image => image.LabelStatus == "reviewed"),
                    inProgress = images.Count(image => image.LabelStatus == "in_progress"),
                }
            );
        }
        return new
        {
            manifest.Status,
            manifest.Description,
            manifest.ParentVersion,
            manifest.CreatedAt,
            manifest.CreatedBy,
            splits,
        };
    }

    public async Task<CocoSplit> ResolveSplitAsync(
        string datasetId,
        string version,
        string split,
        CancellationToken ct
    )
    {
        BenchmarkWorkflowMapper.ValidateSegment(split, nameof(split));
        BenchmarkWorkflowMapper.ValidateSegment(version, nameof(version));
        var container = await ResolveContainerAsync(options.Value.ResolveDefinition(datasetId), ct);
        return new CocoSplit(container, version, split);
    }

    public async Task<BenchmarkCocoIndex> GetIndexAsync(CocoSplit source, CancellationToken ct) =>
        await source.ReadAsync(reader, ct)
        ?? throw new KeyNotFoundException("Annotations not found.");

    public async Task<BlobPage> ListSourcesAsync(
        string datasetId,
        string folder,
        string? continuationToken,
        CancellationToken ct
    )
    {
        if (folder is not ("raw-source-data" or "processed-source-data"))
            throw new ArgumentException("Invalid source folder.");
        var container = await ResolveContainerAsync(options.Value.ResolveDefinition(datasetId), ct);
        var page = await storage.ListBlobNamesAsync(
            reader.BuildBlobLocation(container, folder + "/"),
            continuationToken,
            ct
        );
        return page with
        {
            Names = page.Names.Where(name => IsImage(name) || IsVideo(name)).ToArray(),
        };
    }

    public async Task<BenchmarkImageFile> ReadSourceImageAsync(
        string datasetId,
        string fileName,
        CancellationToken ct
    )
    {
        CocoSplit.ValidateMediaPath(reader, fileName);
        if (!IsImage(fileName))
            throw new ArgumentException("Unsupported image format.");
        var container = await ResolveContainerAsync(options.Value.ResolveDefinition(datasetId), ct);
        return await reader.DownloadDatasetImageFileAsync(container, fileName, fileName);
    }

    public async Task<Uri> PreviewVideoAsync(
        string datasetId,
        string fileName,
        CancellationToken ct
    )
    {
        CocoSplit.ValidateMediaPath(reader, fileName);
        if (!IsVideo(fileName))
            throw new ArgumentException("Expected an MP4 video.");
        var container = await ResolveContainerAsync(options.Value.ResolveDefinition(datasetId), ct);
        return await storage.TryCreateReadSasUriAsync(
            reader.BuildBlobLocation(container, fileName),
            "inline",
            "video/mp4"
        ) ?? throw new KeyNotFoundException("Video preview unavailable.");
    }

    private static bool IsVideo(string name) =>
        name.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase);

    public Task<BenchmarkImageFile> GetImageAsync(
        CocoSplit source,
        string fileName,
        CancellationToken ct
    ) =>
        IsImage(fileName)
            ? source.ReadImageAsync(reader, fileName, ct)
            : throw new ArgumentException("Unsupported image format.");

    private bool IsImage(string name) =>
        reader.ContentTypeForImage(name).StartsWith("image/", StringComparison.Ordinal);
}
