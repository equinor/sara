using System.Text.Json.Nodes;

namespace api.Services.DatasetServices;

public record LabellingChange(int ImageId, string Action, string Revision)
{
    internal void Apply(JsonObject labels, MediaEntry entry, string user)
    {
        var frame = entry.Frames.Single(f => f.Image.Id == ImageId);
        var frames = entry.Frames.ToDictionary(f => f.Image.Id);
        var images = labels["images"]!
            .AsArray()
            .Select(i => i!.AsObject())
            .Where(i => frames.ContainsKey(i["id"]!.GetValue<int>()))
            .ToArray();
        var videoId = frame.Image.VideoId;
        var owner =
            videoId == null
                ? images.Single()
                : labels["videos"]!
                    .AsArray()
                    .Single(v => v!["id"]!.GetValue<int>() == videoId)!
                    .AsObject();
        var now = DateTimeOffset.UtcNow;
        var workflow = new LabellingWorkflow("Ongoing", user, now);
        switch (Action)
        {
            case "confirm" or "undo" when entry.Stage is "Unlabelled" or "Ongoing":
                if (frame.AnnotationCount != 0 || frame.Negative != (Action == "undo"))
                    throw new ArgumentException("Only empty frames can be confirmed as negative.");
                var image = images.Single(i => i["id"]!.GetValue<int>() == ImageId);
                image["confirmed_negative"] = Action == "confirm";
                image["label_status"] = Action == "confirm" ? "in_progress" : "unlabelled";
                break;
            case "submit" when entry.Stage == "Ongoing":
                if (entry.Remaining != 0)
                    throw new ArgumentException("Label or confirm every frame before submitting.");
                workflow = workflow with
                {
                    Stage = "Review",
                    SubmittedAt = now,
                    SubmittedBy = user,
                };
                break;
            case "approve" or "reject" when entry.Stage == "Review":
                workflow = workflow with
                {
                    Stage = Action == "approve" ? "Labelled" : "Ongoing",
                    SubmittedAt = entry.Workflow?.SubmittedAt,
                    SubmittedBy = entry.Workflow?.SubmittedBy,
                    ReviewedBy = user,
                };
                break;
            case "reopen" when entry.Stage == "Labelled":
                break;
            default:
                throw new ArgumentException(
                    "This transition is not available for the current stage."
                );
        }
        if (Action is "approve" or "reject" or "reopen" or "submit")
        {
            foreach (var item in images)
            {
                var source = frames[item["id"]!.GetValue<int>()];
                item["label_status"] = Action == "approve" ? "reviewed" : "in_progress";
                item["confirmed_negative"] = source.Negative;
            }
        }
        owner["labelling"] = System.Text.Json.JsonSerializer.SerializeToNode(workflow);
    }
}
