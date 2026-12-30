using System.Text.Json;
using System.Text.Json.Serialization;
using api.Controllers.Models;
using api.Services.DatasetServices;

namespace api.Services.BenchmarkServices.DatasetFormats;

public record CocoVideoEntry(
    int Id,
    string Name,
    int? Width = null,
    int? Height = null,
    string? Source = null,
    LabellingWorkflow? Labelling = null,
    double? Fps = null,
    double? Duration = null
);

public record CocoImageEntry(
    int Id,
    string FileName,
    int Width,
    int Height,
    int? VideoId = null,
    string? VideoName = null,
    int? FrameIndex = null,
    string? LabelStatus = null,
    bool ConfirmedNegative = false,
    bool? Synthetic = null,
    LabellingWorkflow? Labelling = null
);

public sealed class BenchmarkCocoIndex
{
    private readonly HashSet<int> _ignoredAnnotationIds;

    public IReadOnlyDictionary<int, CocoVideoEntry> Videos { get; }
    public IReadOnlyDictionary<int, CocoImageEntry> Images { get; }
    public IReadOnlyDictionary<
        int,
        IReadOnlyList<BenchmarkCocoAnnotationDto>
    > AnnotationsByImage { get; }

    private BenchmarkCocoIndex(
        Dictionary<int, CocoVideoEntry> videos,
        Dictionary<int, CocoImageEntry> images,
        Dictionary<int, IReadOnlyList<BenchmarkCocoAnnotationDto>> annotationsByImage,
        HashSet<int> ignoredAnnotationIds
    )
    {
        Videos = videos;
        Images = images;
        AnnotationsByImage = annotationsByImage;
        _ignoredAnnotationIds = ignoredAnnotationIds;
    }

    public IReadOnlyList<BenchmarkCocoAnnotationDto> GetAnnotations(int imageId) =>
        AnnotationsByImage.TryGetValue(imageId, out var list) ? list : [];

    public bool IsIgnoredAnnotation(int annotationId) =>
        _ignoredAnnotationIds.Contains(annotationId);

    public static Task<BenchmarkCocoIndex> ParseAsync(
        Stream stream,
        CancellationToken cancellationToken = default
    ) => ParseLabelsAsync(stream, null, cancellationToken);

    public static async Task<BenchmarkCocoIndex> ParseLabelsAsync(
        Stream stream,
        ReviewedImport? imported,
        CancellationToken cancellationToken
    )
    {
        var raw = await JsonSerializer.DeserializeAsync<RawCocoDataset>(
            stream,
            cancellationToken: cancellationToken
        ) ?? throw new JsonException("COCO dataset JSON was null.");

        var categories = raw.Categories.ToDictionary(c => c.Id, c => c.Name);
        var reviewedImport =
            imported != null
            && raw.Images.All(img => img.LabelStatus is null)
            && raw.Images.Count == imported.ImageCount
            && imported.NegativeCount
                == raw.Images.Count - raw.Annotations.Select(a => a.ImageId).Distinct().Count();
        var videos = (raw.Videos ?? []).ToDictionary(
            v => v.Id,
            v => new CocoVideoEntry(
                v.Id,
                v.Name,
                v.Width,
                v.Height,
                v.Source,
                v.Labelling,
                v.Fps,
                v.Duration
            )
        );
        var images = raw.Images.ToDictionary(
            img => img.Id,
            img =>
            {
                string? videoName = null;
                if (img.VideoId.HasValue && videos.TryGetValue(img.VideoId.Value, out var video))
                {
                    videoName = video.Name;
                }
                return new CocoImageEntry(
                    img.Id,
                    img.FileName,
                    img.Width,
                    img.Height,
                    img.VideoId,
                    videoName,
                    img.FrameIndex,
                    img.LabelStatus ?? (reviewedImport ? "reviewed" : "unlabelled"),
                    img.ConfirmedNegative,
                    img.Synthetic,
                    img.Labelling
                );
            }
        );

        var grouped = new Dictionary<int, List<BenchmarkCocoAnnotationDto>>();
        var ignoredAnnotationIds = new HashSet<int>();
        foreach (var ann in raw.Annotations)
        {
            if (IsTruthyFlag(ann.Ignore))
            {
                ignoredAnnotationIds.Add(ann.Id);
            }
            if (!grouped.TryGetValue(ann.ImageId, out var list))
            {
                list = [];
                grouped[ann.ImageId] = list;
            }
            var categoryName = categories.GetValueOrDefault(
                ann.CategoryId,
                $"class-{ann.CategoryId}"
            );
            list.Add(
                new BenchmarkCocoAnnotationDto(
                    ann.Id,
                    ann.ImageId,
                    ann.CategoryId,
                    categoryName,
                    ann.Bbox,
                    ann.Area,
                    ann.Score,
                    ann.Segmentation?.Clone(),
                    ann.MeanBrightness
                )
            );
        }

        return new BenchmarkCocoIndex(
            videos,
            images,
            grouped.ToDictionary(
                kvp => kvp.Key,
                kvp => (IReadOnlyList<BenchmarkCocoAnnotationDto>)kvp.Value
            ),
            ignoredAnnotationIds
        );
    }

    private static bool IsTruthyFlag(JsonElement? element)
    {
        if (element is not { } value)
        {
            return false;
        }
        return value.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.Number => value.TryGetDouble(out var number) && number != 0,
            _ => false,
        };
    }

    private sealed class RawCocoDataset
    {
        [JsonPropertyName("videos")]
        public List<RawCocoVideo>? Videos { get; set; }

        [JsonPropertyName("categories")]
        public List<RawCocoCategory> Categories { get; set; } = [];

        [JsonPropertyName("images")]
        public List<RawCocoImage> Images { get; set; } = [];

        [JsonPropertyName("annotations")]
        public List<RawCocoAnnotation> Annotations { get; set; } = [];
    }

    private sealed class RawCocoVideo
    {
        [JsonPropertyName("fps")]
        [JsonNumberHandling(JsonNumberHandling.AllowReadingFromString)]
        public double? Fps { get; set; }

        [JsonPropertyName("duration_seconds")]
        [JsonNumberHandling(JsonNumberHandling.AllowReadingFromString)]
        public double? Duration { get; set; }

        [JsonPropertyName("source")]
        public string? Source { get; set; }

        [JsonPropertyName("labelling")]
        public LabellingWorkflow? Labelling { get; set; }

        [JsonPropertyName("id")]
        public int Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = "";

        [JsonPropertyName("width")]
        public int? Width { get; set; }

        [JsonPropertyName("height")]
        public int? Height { get; set; }
    }

    private sealed class RawCocoCategory
    {
        [JsonPropertyName("id")]
        public int Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = "";
    }

    private sealed class RawCocoImage
    {
        [JsonPropertyName("confirmed_negative")]
        public bool ConfirmedNegative { get; set; }

        [JsonPropertyName("synthetic")]
        public bool? Synthetic { get; set; }

        [JsonPropertyName("labelling")]
        public LabellingWorkflow? Labelling { get; set; }

        [JsonPropertyName("id")]
        public int Id { get; set; }

        [JsonPropertyName("file_name")]
        public string FileName { get; set; } = "";

        [JsonPropertyName("width")]
        public int Width { get; set; }

        [JsonPropertyName("height")]
        public int Height { get; set; }

        [JsonPropertyName("video_id")]
        public int? VideoId { get; set; }

        [JsonPropertyName("frame_index")]
        public int? FrameIndex { get; set; }

        [JsonPropertyName("label_status")]
        public string? LabelStatus { get; set; }
    }

    private sealed class RawCocoAnnotation
    {
        [JsonPropertyName("id")]
        public int Id { get; set; }

        [JsonPropertyName("image_id")]
        public int ImageId { get; set; }

        [JsonPropertyName("category_id")]
        public int CategoryId { get; set; }

        [JsonPropertyName("bbox")]
        public List<double>? Bbox { get; set; }

        [JsonPropertyName("area")]
        public double? Area { get; set; }

        [JsonPropertyName("score")]
        public double? Score { get; set; }

        [JsonPropertyName("mean_brightness")]
        public double? MeanBrightness { get; set; }

        [JsonPropertyName("ignore")]
        public JsonElement? Ignore { get; set; }

        [JsonPropertyName("segmentation")]
        public JsonElement? Segmentation { get; set; }
    }
}
