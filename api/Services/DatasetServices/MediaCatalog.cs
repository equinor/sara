using api.Services.BenchmarkServices;

namespace api.Services.DatasetServices;

internal record MediaCatalog(string Status, string[] Splits, MediaEntry[] Entries)
{
    public object Summary() =>
        new
        {
            Status,
            Splits,
            videos = Entries.Count(e => e.Type == "Video"),
            images = Entries.Count(e => e.Type == "Image"),
            frames = Entries.Sum(e => e.FrameCount),
            annotations = Entries.Sum(e => e.AnnotationCount),
            negatives = Entries.Sum(e => e.Negatives),
            completed = Entries.Sum(e => e.Completed),
            approved = Entries.Where(e => e.Stage == "Labelled").Sum(e => e.FrameCount),
            stages = Entries.GroupBy(e => e.Stage).ToDictionary(g => g.Key, g => g.Count()),
            classes = Entries.SelectMany(e => e.Classes).Distinct().Order(),
            resolutions = Entries.Select(e => $"{e.Width}×{e.Height}").Distinct().Order(),
        };

    public MediaPage List(MediaQuery query)
    {
        var entries = query.Apply(Entries);
        var next =
            Status == "draft"
                ? entries.FirstOrDefault(e => e.Stage == "Ongoing")
                    ?? entries.FirstOrDefault(e => e.Stage == "Unlabelled")
                : null;
        return query.Page(entries, next);
    }

    public object Detail(MediaQuery query, string currentSplit, int image)
    {
        var current = Entries.FirstOrDefault(e =>
            e.Split == currentSplit && e.Frames.Any(f => f.Image.Id == image)
        ) ?? throw new KeyNotFoundException("This media item no longer exists.");
        if (current.Type == "Video")
            return new
            {
                Status,
                current,
                frames = current.Frames.Select(f => f.Describe()),
                offset = 0,
                total = current.FrameCount,
            };
        var images = query.Apply(Entries.Where(e => e.Type == "Image"), current);
        int index = Array.IndexOf(images, current);
        int offset = Math.Max(0, index - 3);
        return new
        {
            Status,
            current,
            frames = images[offset..Math.Min(images.Length, index + 4)]
                .Select(e => e.Frames[0].Describe()),
            offset,
            total = images.Length,
        };
    }
}

public class MediaCatalogService(
    DatasetViewerService viewer,
    IBenchmarkBlobReader reader,
    IBenchmarkIndexCache cache
)
{
    internal async Task<MediaCatalog> LoadAsync(
        string datasetId,
        string version,
        CancellationToken ct
    )
    {
        BenchmarkWorkflowMapper.ValidateSegment(version, nameof(version));
        var container = await viewer.ResolveContainerAsync(datasetId, ct);
        var manifest = await CocoManifest.LoadAsync(reader, container, version, ct);
        var splits = await Task.WhenAll(
            manifest.Splits.Select(async name =>
            {
                BenchmarkWorkflowMapper.ValidateSegment(name, nameof(name));
                var split = new CocoSplit(container, version, name);
                var tag = await reader.GetRevisionAsync(container, split.AnnotationPath, ct);
                var revision = $"{manifest.Revision}:{tag}";
                return await cache.GetOrLoadAsync<MediaEntry[]>(
                    $"media:{container}/{split.AnnotationPath}:{revision}",
                    async token =>
                    {
                        var index = await split.ReadAsync(reader, token, manifest, tag)
                            ?? throw new KeyNotFoundException("Missing annotations.");
                        var entries = MediaEntry.Group(name, revision, index).ToArray();
                        return new CachedBenchmarkPayload<MediaEntry[]>(
                            entries,
                            entries.Length * 1024L + index.Images.Count * 512L
                        );
                    },
                    ct
                ) ?? throw new KeyNotFoundException("Missing media.");
            })
        );
        return new MediaCatalog(
            manifest.Status,
            manifest.Splits,
            splits.SelectMany(s => s).ToArray()
        );
    }
}
