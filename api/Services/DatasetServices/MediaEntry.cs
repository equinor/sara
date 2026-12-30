using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using api.Services.BenchmarkServices.DatasetFormats;

namespace api.Services.DatasetServices;

public record LabellingWorkflow(
    string Stage,
    string UpdatedBy,
    DateTimeOffset UpdatedAt,
    string? SubmittedBy = null,
    DateTimeOffset? SubmittedAt = null,
    string? ReviewedBy = null
);

internal record MediaFrame(CocoImageEntry Image, string Split, string Revision, int AnnotationCount)
{
    public bool Negative =>
        AnnotationCount == 0 && (Image.ConfirmedNegative || Image.LabelStatus == "reviewed");
    public bool Complete => AnnotationCount > 0 || Negative;

    public object Describe() =>
        new
        {
            Image.Id,
            Image.FileName,
            Image.Width,
            Image.Height,
            Image.VideoId,
            Image.VideoName,
            Image.FrameIndex,
            Image.LabelStatus,
            AnnotationCount,
            Split,
            Revision,
            Complete,
            Negative,
        };
}

internal record MediaEntry(
    string Split,
    string Name,
    string FileName,
    string Type,
    string Stage,
    string Source,
    int ImageId,
    int PreviewId,
    int FrameCount,
    int Completed,
    int Negatives,
    int AnnotationCount,
    int Width,
    int Height,
    double? Fps,
    double? Duration,
    LabellingWorkflow? Workflow,
    string[] Classes,
    [property: JsonIgnore] MediaFrame[] Frames
)
{
    public double Progress => (double)Completed / FrameCount;
    public int Remaining => FrameCount - Completed;
    public int ResumeId => Frames.FirstOrDefault(f => !f.Complete)?.Image.Id ?? ImageId;

    public static IEnumerable<MediaEntry> Group(
        string split,
        string revision,
        BenchmarkCocoIndex index
    )
    {
        var groups = index.Images.Values.GroupBy(i =>
            (Video: i.VideoId.HasValue, Id: i.VideoId ?? i.Id)
        );
        foreach (var group in groups)
        {
            var frames = group
                .OrderBy(i => i.FrameIndex ?? i.Id)
                .ThenBy(i => i.Id)
                .Select(i => new MediaFrame(i, split, revision, index.GetAnnotations(i.Id).Count))
                .ToArray();
            var first = frames[0].Image;
            var video = group.Key.Video ? index.Videos.GetValueOrDefault(group.Key.Id) : null;
            var file = video?.Source ?? first.FileName;
            var name = group.Key.Video ? video?.Name ?? $"Video {group.Key.Id}" : DisplayName(file);
            var workflow = group.Key.Video ? video?.Labelling : first.Labelling;
            var categories = frames
                .SelectMany(f => index.GetAnnotations(f.Image.Id))
                .Select(a => a.CategoryName)
                .Distinct()
                .Order()
                .ToArray();
            var source =
                first.Synthetic == true
                || file.StartsWith("raw-source-data/synthetic/", StringComparison.Ordinal)
                    ? "Synthetic"
                : first.Synthetic == false || video?.Source != null ? "Real"
                : "Unknown";
            yield return new MediaEntry(
                split,
                name,
                file,
                group.Key.Video ? "Video" : "Image",
                StageFor(frames, workflow),
                source,
                first.Id,
                frames[frames.Length / 2].Image.Id,
                frames.Length,
                frames.Count(f => f.Complete),
                frames.Count(f => f.Negative),
                frames.Sum(f => f.AnnotationCount),
                first.Width,
                first.Height,
                video?.Fps,
                video?.Duration,
                workflow,
                categories,
                frames
            );
        }
    }

    private static string StageFor(MediaFrame[] frames, LabellingWorkflow? workflow)
    {
        if (workflow?.Stage == "Review" && frames.All(f => f.Complete))
            return "Review";
        if (frames.All(f => f.Image.LabelStatus == "reviewed"))
            return "Labelled";
        return frames.Any(f => f.Complete || f.Image.LabelStatus == "in_progress")
            ? "Ongoing"
            : "Unlabelled";
    }

    private static string DisplayName(string path)
    {
        var file = Path.GetFileName(path);
        var match = Regex.Match(file, @"^nsv_[a-f\d]{32}_(\d+)\.jpg$", RegexOptions.IgnoreCase);
        return match.Success ? $"NSV {match.Groups[1].Value}" : file;
    }
}
