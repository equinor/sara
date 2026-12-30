using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using api.Configurations;
using api.Services.BenchmarkServices;
using Azure.Storage.Blobs;
using Microsoft.Extensions.Options;

namespace api.Services.DatasetServices;

public record CreateDatasetDraft(
    string Version,
    string? Description,
    string? ParentVersion,
    bool IncludeAnnotations,
    string Revision,
    Dictionary<string, string> Selections
);

internal record DraftCatalog(
    BlobContainerClient Container,
    DatasetParent Parent,
    List<SourceGroup> Groups
)
{
    public string Revision
    {
        get
        {
            var media = Groups.Select(group => new
            {
                group.Name,
                group.FirstFrame,
                files = group.Images.Select(file => new
                {
                    file.Name,
                    etag = file.Properties.ETag.ToString(),
                }),
            });
            var snapshot = JsonSerializer.SerializeToUtf8Bytes(new { Parent.Revisions, media });
            return Convert.ToHexStringLower(SHA256.HashData(snapshot));
        }
    }

    public object Describe(SourceGroup group)
    {
        var existing = group
            .Images.Select(f => Parent.Images.GetValueOrDefault(f.Name))
            .OfType<ParentImage>()
            .ToList();
        var splits = existing.Select(entry => entry.Split).Distinct().ToList();
        int Count(string status) =>
            existing.Count(entry => entry.Image["label_status"]?.GetValue<string>() == status);
        return new
        {
            group.Name,
            group.Video,
            images = group.Images.Length,
            preview = group.Images.FirstOrDefault()?.Name,
            existing = existing.Count,
            split = splits.Count == 1 ? splits[0] : null,
            reviewed = Count("reviewed"),
            inProgress = Count("in_progress"),
        };
    }
}

public class DatasetDraftService(
    IOptions<BenchmarkOptions> options,
    DatasetViewerService viewer,
    IBenchmarkBlobReader reader,
    IBlobStorageService storage
)
{
    private async Task<DraftCatalog> LoadAsync(
        BenchmarkDefinition definition,
        string? version,
        CancellationToken ct
    )
    {
        var name = await viewer.ResolveContainerAsync(definition, ct);
        var container = storage.GetContainerClient(options.Value.StorageAccount, name);
        var groups = await DatasetSources.ListAsync(container, reader, ct);
        var parent = await DatasetParent.ReadAsync(container, reader, version, ct);
        return new DraftCatalog(container, parent, groups);
    }

    public async Task<object> CatalogAsync(
        string datasetId,
        string? parentVersion,
        CancellationToken ct
    )
    {
        var catalog = await LoadAsync(
            options.Value.ResolveDefinition(datasetId),
            parentVersion,
            ct
        );
        var sources = catalog.Groups.Select(catalog.Describe).ToArray();
        var missing = catalog
            .Parent.Images.Keys.Except(catalog.Groups.SelectMany(g => g.Images).Select(f => f.Name))
            .Count();
        return new
        {
            catalog.Revision,
            sources,
            missing,
        };
    }

    private static void ValidateRequest(CreateDatasetDraft request)
    {
        if (
            !Regex.IsMatch(request.Version, @"\Av[0-9]{3,9}\z")
            || request.Description?.Length > 1000
        )
            throw new ArgumentException(
                "Use a version like v003 and a description of at most 1000 characters."
            );
        if (
            request.Selections.Count == 0
            || request.Selections.Values.Any(split => split is not ("train" or "val" or "test"))
        )
            throw new ArgumentException("Select media and assign each item to train, val or test.");
    }

    public async Task CreateAsync(
        string datasetId,
        CreateDatasetDraft request,
        string? author,
        CancellationToken ct
    )
    {
        ValidateRequest(request);
        var definition = options.Value.ResolveDefinition(datasetId);
        if (
            await reader.ExistsAsync(
                definition.Container,
                $"{request.Version}/dataset/manifest.json"
            )
        )
            throw new DatasetConflictException("This version already exists.");
        var catalog = await LoadAsync(definition, request.ParentVersion, ct);
        if (request.Revision != catalog.Revision)
            throw new DatasetConflictException(
                "Media or parent labels changed. Reopen the wizard to refresh the selection."
            );
        var selected = catalog.Groups.Where(g => request.Selections.ContainsKey(g.Name)).ToList();
        if (selected.Count != request.Selections.Count || selected.Any(g => g.Images.Length == 0))
            throw new ArgumentException("Choose available images or videos with extracted frames.");
        var files = selected.SelectMany(g => g.Images).ToList();
        foreach (var file in files)
            CocoSplit.ValidateMediaPath(reader, file.Name);
        var media = await DraftMedia.ResolveAsync(
            catalog.Container,
            files,
            catalog.Parent,
            request.IncludeAnnotations,
            ct
        );
        var splits = selected
            .GroupBy(g => request.Selections[g.Name])
            .ToDictionary(group => group.Key, group => new DraftSplit(group, media));
        await DatasetDraftWriter.SaveAsync(
            catalog,
            definition.Id,
            request,
            author,
            splits,
            files,
            ct
        );
    }
}

public class DatasetConflictException(string message) : Exception(message);
