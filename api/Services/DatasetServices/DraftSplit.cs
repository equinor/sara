using System.Text.Json.Nodes;

namespace api.Services.DatasetServices;

internal sealed class DraftSplit
{
    private readonly JsonArray images = [];
    private readonly JsonArray annotations = [];
    private readonly JsonArray videos = [];

    public DraftSplit(
        IEnumerable<SourceGroup> sources,
        IReadOnlyDictionary<string, DraftMedia> media
    )
    {
        foreach (var source in sources)
        {
            if (source.Video)
                AddVideo(source, media[source.Images[0].Name]);
            for (var frame = 0; frame < source.Images.Length; frame++)
                AddImage(source, frame, media[source.Images[frame].Name]);
        }
    }

    private void AddVideo(SourceGroup source, DraftMedia first) =>
        videos.Add(
            new JsonObject
            {
                ["id"] = videos.Count + 1,
                ["name"] = Path.GetFileNameWithoutExtension(source.Name),
                ["source"] = source.Name,
                ["width"] = first.Width,
                ["height"] = first.Height,
            }
        );

    private void AddImage(SourceGroup source, int frame, DraftMedia entry)
    {
        var name = source.Images[frame].Name;
        var image = entry.Parent?.Image.DeepClone().AsObject()
            ?? new JsonObject
            {
                ["file_name"] = name,
                ["width"] = entry.Width,
                ["height"] = entry.Height,
                ["label_status"] = "unlabelled",
            };
        image["id"] = images.Count + 1;
        image.Remove("labelling");
        if (source.Video)
        {
            image["video_id"] = videos.Count;
            image["frame_index"] = frame;
            image["original_frame_index"] ??= source.FirstFrame + frame;
        }
        images.Add(image);
        foreach (var original in entry.Parent?.Annotations ?? [])
        {
            var annotation = original.DeepClone();
            annotation["id"] = annotations.Count + 1;
            annotation["image_id"] = images.Count;
            annotations.Add(annotation);
        }
    }

    public BinaryData Serialize(JsonArray categories)
    {
        var document = new JsonObject
        {
            ["categories"] = categories.DeepClone(),
            ["images"] = images,
            ["annotations"] = annotations,
        };
        if (videos.Count > 0)
            document["videos"] = videos;
        return BinaryData.FromObjectAsJson(document);
    }

    public object Counts()
    {
        int Count(string status) =>
            images.Count(i => i!["label_status"]?.GetValue<string>() == status);
        return new
        {
            images = images.Count,
            annotations = annotations.Count,
            reviewed = Count("reviewed"),
            in_progress = Count("in_progress"),
            unlabelled = Count("unlabelled"),
        };
    }
}
