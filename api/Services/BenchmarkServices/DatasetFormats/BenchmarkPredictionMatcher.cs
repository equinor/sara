using api.Controllers.Models;

namespace api.Services.BenchmarkServices.DatasetFormats;

public static class BenchmarkPredictionMatcher
{
    public const double TruePositiveIouThreshold = 0.1;
    private const double IgnoreOverlapThreshold = 0.5;

    public static IReadOnlyList<BenchmarkPredictionPointDto> BuildPredictionPoints(
        BenchmarkCocoIndex gtIndex,
        BenchmarkCocoIndex predIndex
    )
    {
        List<BenchmarkPredictionPointDto> points = [];

        foreach (var (imageId, predictions) in predIndex.AnnotationsByImage)
        {
            if (
                !gtIndex.Images.TryGetValue(imageId, out var image)
                || image.Width <= 0
                || image.Height <= 0
            )
            {
                continue;
            }

            var imagePixels = (double)image.Width * image.Height;
            var (regularGt, ignoredGt) = PartitionGroundTruth(gtIndex, imageId);

            foreach (var prediction in predictions)
            {
                var point = ClassifyPrediction(
                    imageId,
                    imagePixels,
                    prediction,
                    regularGt,
                    ignoredGt
                );
                if (point is not null)
                {
                    points.Add(point);
                }
            }
        }

        return points;
    }

    private static (
        List<BenchmarkCocoAnnotationDto> Regular,
        List<BenchmarkCocoAnnotationDto> Ignored
    ) PartitionGroundTruth(BenchmarkCocoIndex gtIndex, int imageId)
    {
        List<BenchmarkCocoAnnotationDto> regular = [];
        List<BenchmarkCocoAnnotationDto> ignored = [];

        foreach (var ann in gtIndex.GetAnnotations(imageId))
        {
            if (ComputeBboxArea(ann.Bbox) is null)
            {
                continue;
            }
            if (gtIndex.IsIgnoredAnnotation(ann.Id))
            {
                ignored.Add(ann);
            }
            else
            {
                regular.Add(ann);
            }
        }

        return (regular, ignored);
    }

    private static BenchmarkPredictionPointDto? ClassifyPrediction(
        int imageId,
        double imagePixels,
        BenchmarkCocoAnnotationDto prediction,
        IReadOnlyList<BenchmarkCocoAnnotationDto> regularGt,
        IReadOnlyList<BenchmarkCocoAnnotationDto> ignoredGt
    )
    {
        if (prediction.Score is not { } score || !double.IsFinite(score))
        {
            return null;
        }

        var predBoxArea = ComputeBboxArea(prediction.Bbox);
        var effectiveArea =
            prediction.Area is { } area && double.IsFinite(area) && area > 0 ? area : predBoxArea;
        if (effectiveArea is null or <= 0)
        {
            return null;
        }

        var maxIou = 0.0;
        if (prediction.Bbox is not null && predBoxArea is not null)
        {
            foreach (var gt in regularGt)
            {
                var iou = ComputeBboxIou(prediction.Bbox, gt.Bbox!);
                if (iou > maxIou)
                {
                    maxIou = iou;
                }
            }

            if (
                maxIou < TruePositiveIouThreshold
                && IsMostlyInsideIgnoreRegion(prediction.Bbox, predBoxArea.Value, ignoredGt)
            )
            {
                return null;
            }
        }

        var relativeArea = Math.Clamp(effectiveArea.Value / imagePixels, 0.0, 1.0);
        var meanBrightness =
            prediction.MeanBrightness is { } brightness && double.IsFinite(brightness)
                ? brightness
                : (double?)null;
        return new BenchmarkPredictionPointDto(
            ImageId: imageId,
            AnnotationId: prediction.Id,
            CategoryName: prediction.CategoryName,
            Score: score,
            RelativeArea: relativeArea,
            IsTruePositive: maxIou >= TruePositiveIouThreshold,
            MaxIou: maxIou,
            MeanBrightness: meanBrightness
        );
    }

    private static bool IsMostlyInsideIgnoreRegion(
        IReadOnlyList<double> predBbox,
        double predBoxArea,
        IReadOnlyList<BenchmarkCocoAnnotationDto> ignoredGt
    )
    {
        foreach (var ignore in ignoredGt)
        {
            var intersection = ComputeBboxIntersectionArea(predBbox, ignore.Bbox!);
            if (intersection / predBoxArea >= IgnoreOverlapThreshold)
            {
                return true;
            }
        }
        return false;
    }

    private static double? ComputeBboxArea(IReadOnlyList<double>? bbox)
    {
        if (bbox is null || bbox.Count != 4)
        {
            return null;
        }
        var x = bbox[0];
        var y = bbox[1];
        var w = bbox[2];
        var h = bbox[3];
        if (
            !double.IsFinite(x)
            || !double.IsFinite(y)
            || !double.IsFinite(w)
            || !double.IsFinite(h)
            || w <= 0
            || h <= 0
        )
        {
            return null;
        }
        return w * h;
    }

    private static double ComputeBboxIntersectionArea(
        IReadOnlyList<double> a,
        IReadOnlyList<double> b
    )
    {
        var x1 = Math.Max(a[0], b[0]);
        var y1 = Math.Max(a[1], b[1]);
        var x2 = Math.Min(a[0] + a[2], b[0] + b[2]);
        var y2 = Math.Min(a[1] + a[3], b[1] + b[3]);
        var width = x2 - x1;
        var height = y2 - y1;
        return width > 0 && height > 0 ? width * height : 0.0;
    }

    private static double ComputeBboxIou(IReadOnlyList<double> a, IReadOnlyList<double> b)
    {
        var intersection = ComputeBboxIntersectionArea(a, b);
        if (intersection <= 0)
        {
            return 0.0;
        }
        var union = a[2] * a[3] + b[2] * b[3] - intersection;
        return union > 0 ? intersection / union : 0.0;
    }
}
