using System.ComponentModel.DataAnnotations;
using api.Controllers.Models;

namespace api.Services.DatasetServices;

internal class MediaPage : PagedResponse<MediaEntry>
{
    public MediaTarget? Next { get; init; }
}

internal record MediaTarget(string Split, int ResumeId);

public class MediaQuery
{
    [Range(1, 10000000)]
    public int PageNumber { get; init; } = 1;

    [Range(1, 100)]
    public int PageSize { get; init; } = 25;
    public string? Search { get; init; }
    public string? Split { get; init; }
    public string? Stage { get; init; }
    public string? Type { get; init; }
    public string? Source { get; init; }
    public string? Category { get; init; }
    public string? Contents { get; init; }
    public string? Resolution { get; init; }
    public int? MinFrames { get; init; }
    public int? MaxFrames { get; init; }
    public int? MinAnnotations { get; init; }
    public int? MaxAnnotations { get; init; }
    public int? MinProgress { get; init; }
    public int? MaxProgress { get; init; }
    public string? SortBy { get; init; }
    public string? Order { get; init; }

    private static readonly string[] StageOrder = ["Review", "Ongoing", "Unlabelled", "Labelled"];
    private static readonly StringComparer Natural = StringComparer.Create(
        System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.CompareOptions.NumericOrdering
            | System.Globalization.CompareOptions.IgnoreCase
    );

    internal MediaEntry[] Apply(IEnumerable<MediaEntry> rows, MediaEntry? include = null)
    {
        var filtered = rows.Where(row => ReferenceEquals(row, include) || Matches(row));
        var sorted = SortBy switch
        {
            "name" => Sort(filtered, r => r.Name, Natural),
            "fileName" => Sort(filtered, r => r.FileName, Natural),
            "type" => Sort(filtered, r => r.Type),
            "source" => Sort(filtered, r => r.Source),
            "split" => Sort(filtered, r => r.Split),
            "frameCount" => Sort(filtered, r => r.FrameCount),
            "annotationCount" => Sort(filtered, r => r.AnnotationCount),
            "progress" => Sort(filtered, r => r.Progress),
            "remaining" => Sort(filtered, r => r.Remaining),
            "negatives" => Sort(filtered, r => r.Negatives),
            "resolution" => Sort(filtered, r => (long)r.Width * r.Height),
            "fps" => Sort(filtered, r => r.Fps),
            "duration" => Sort(filtered, r => r.Duration),
            "updated" => Sort(filtered, r => r.Workflow?.UpdatedAt),
            null or "stage" => Sort(filtered, r => Array.IndexOf(StageOrder, r.Stage)),
            _ => throw new ArgumentException("Unknown media sort column."),
        };
        return sorted
            .ThenBy(r => r.Name, Natural)
            .ThenBy(r => r.Split, StringComparer.Ordinal)
            .ThenBy(r => r.ImageId)
            .ToArray();
    }

    private IOrderedEnumerable<MediaEntry> Sort<T>(
        IEnumerable<MediaEntry> rows,
        Func<MediaEntry, T> key,
        IComparer<T>? comparer = null
    ) => Order == "desc" ? rows.OrderByDescending(key, comparer) : rows.OrderBy(key, comparer);

    private bool Matches(MediaEntry item) =>
        (
            Search == null
            || item.Name.Contains(Search, StringComparison.OrdinalIgnoreCase)
            || item.FileName.Contains(Search, StringComparison.OrdinalIgnoreCase)
        )
        && (Split == null || Split == item.Split)
        && (Stage == null || Stage == item.Stage)
        && (Type == null || Type == item.Type)
        && (Source == null || Source == item.Source)
        && (Category == null || item.Classes.Contains(Category))
        && (Resolution == null || Resolution == $"{item.Width}×{item.Height}")
        && (
            Contents switch
            {
                "positive" => item.AnnotationCount > 0,
                "negative" => item.Negatives == item.FrameCount,
                _ => true,
            }
        )
        && InRange(item.FrameCount, MinFrames, MaxFrames)
        && InRange(item.AnnotationCount, MinAnnotations, MaxAnnotations)
        && InRange(item.Progress * 100, MinProgress, MaxProgress);

    private static bool InRange(double value, int? min, int? max) =>
        (min == null || value >= min) && (max == null || value <= max);

    internal MediaPage Page(MediaEntry[] entries, MediaEntry? next) =>
        new()
        {
            PageNumber = PageNumber,
            PageSize = PageSize,
            TotalCount = entries.Length,
            TotalPages = (int)Math.Ceiling(entries.Length / (double)PageSize),
            Items = entries.Skip((PageNumber - 1) * PageSize).Take(PageSize).ToList(),
            Next = next == null ? null : new MediaTarget(next.Split, next.ResumeId),
        };
}
