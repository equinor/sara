using System.Text.Json;
using api.Services.BenchmarkServices;

namespace api.Services.DatasetServices;

public record ReviewedImport(string Digest, int ImageCount, int NegativeCount);

public record CocoManifest(
    string Status,
    string[] Splits,
    Dictionary<string, string> Pins,
    bool ChecksumPinned,
    Dictionary<string, ReviewedImport> Imports,
    string Revision,
    string? Description,
    string? ParentVersion,
    string? CreatedAt,
    string? CreatedBy
)
{
    public string? MediaVersion(string path)
    {
        if (Status == "draft" || ChecksumPinned)
            return null;
        if (Pins.TryGetValue(path, out var pin) && !string.IsNullOrWhiteSpace(pin))
            return pin;
        throw new InvalidOperationException(
            $"Published dataset lacks a blob version for '{path}'."
        );
    }

    public static async Task<CocoManifest> LoadAsync(
        IBenchmarkBlobReader reader,
        string container,
        string version,
        CancellationToken ct
    )
    {
        var path = $"{version}/dataset/manifest.json";
        var revision = await reader.GetRevisionAsync(container, path, ct);
        return await reader.GetCachedIndexAsync(
            $"manifest:{revision}",
            container,
            path,
            (stream, token) => ParseAsync(stream, version, revision, token),
            ct
        ) ?? throw new KeyNotFoundException("Dataset manifest not found.");
    }

    private static async Task<CocoManifest> ParseAsync(
        Stream stream,
        string version,
        string revision,
        CancellationToken ct
    )
    {
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        var root = document.RootElement;
        var status = root.GetProperty("status").GetString();
        if (
            root.GetProperty("schema_version").GetInt32() != 2
            || root.GetProperty("media_root").GetString() != "container"
            || root.GetProperty("version").GetString() != version
            || status is not ("draft" or "published")
        )
            throw new InvalidOperationException(
                "Expected a schema v2 container-relative dataset manifest."
            );
        var splits = root.GetProperty("splits").EnumerateObject().ToArray();
        var checksumPinned =
            status == "published"
            && root.TryGetProperty("media_pin", out var mode)
            && mode.GetString() == "sha256";
        var pins = new Dictionary<string, string>(StringComparer.Ordinal);
        if (status == "published")
            foreach (var item in root.GetProperty("artifacts").EnumerateObject())
                if (
                    item.Value.TryGetProperty(checksumPinned ? "sha256" : "version_id", out var id)
                    && id.GetString() is string pin
                )
                    pins.Add(item.Name, pin);
        return new CocoManifest(
            status,
            splits.Select(x => x.Name).ToArray(),
            pins,
            checksumPinned,
            ReadImports(root, splits),
            revision,
            root.TryGetProperty("description", out var description)
                ? description.GetString()
                : null,
            root.TryGetProperty("parent_version", out var parent) ? parent.GetString() : null,
            root.TryGetProperty("created_at", out var date) ? date.GetString() : null,
            root.TryGetProperty("created_by", out var author) ? author.GetString() : null
        );
    }

    private static Dictionary<string, ReviewedImport> ReadImports(
        JsonElement root,
        JsonProperty[] splits
    )
    {
        var imported = new Dictionary<string, ReviewedImport>();
        if (!root.TryGetProperty("artifacts", out var artifacts))
            return imported;
        foreach (var split in splits)
        {
            var counts = split.Value.TryGetProperty("counts", out var nested)
                ? nested
                : split.Value;
            var hasPeople =
                counts.TryGetProperty("images_with_people", out var people)
                && people.GetInt32() > 0;
            var hasBoxes = counts.TryGetProperty("boxes", out var boxes) && boxes.GetInt32() > 0;
            if (!hasPeople && !hasBoxes)
                continue;
            var negativeKey = hasPeople ? "confirmed_negative_images" : "negative_images";
            if (
                counts.TryGetProperty("images", out var total)
                && counts.TryGetProperty(negativeKey, out var negatives)
                && artifacts.TryGetProperty(
                    $"annotations/instances_{split.Name}.json",
                    out var annotation
                )
                && annotation.TryGetProperty("sha256", out var hash)
                && hash.GetString() is string digest
            )
                imported[split.Name] = new ReviewedImport(
                    digest,
                    total.GetInt32(),
                    negatives.GetInt32()
                );
        }
        return imported;
    }
}
