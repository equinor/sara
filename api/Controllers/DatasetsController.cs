using System.Text.Json;
using api.Services;
using api.Services.DatasetServices;
using Azure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace api.Controllers;

[ApiController]
[Authorize(Policy = InstallationAccess.AdminPolicy)]
[Route("datasets/{datasetId}")]
public class DatasetsController(
    DatasetViewerService viewer,
    DatasetDraftService drafts,
    MediaCatalogService media,
    MediaThumbnails thumbnails,
    LabellingWriter writer
) : ControllerBase
{
    [HttpGet("versions/{version}/media")]
    public Task<IActionResult> Media(
        string datasetId,
        string version,
        [FromQuery] MediaQuery query,
        CancellationToken ct
    ) => ExecuteAsync(async () => Ok((await media.LoadAsync(datasetId, version, ct)).List(query)));

    [HttpGet("versions/{version}/media/summary")]
    public Task<IActionResult> MediaSummary(
        string datasetId,
        string version,
        CancellationToken ct
    ) => ExecuteAsync(async () => Ok((await media.LoadAsync(datasetId, version, ct)).Summary()));

    [HttpGet("versions/{version}/splits/{split}/media/{imageId:int}")]
    public Task<IActionResult> Detail(
        string datasetId,
        string version,
        string split,
        int imageId,
        [FromQuery] MediaQuery query,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
            Ok((await media.LoadAsync(datasetId, version, ct)).Detail(query, split, imageId))
        );

    [HttpGet("versions/{version}/splits/{split}/thumbnail/{imageId:int}")]
    public Task<IActionResult> Thumbnail(
        string datasetId,
        string version,
        string split,
        int imageId,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
            File(
                await thumbnails.GetAsync(
                    await viewer.ResolveSplitAsync(datasetId, version, split, ct),
                    imageId,
                    ct
                ),
                "image/jpeg"
            )
        );

    [HttpPost("versions/{version}/splits/{split}/labelling")]
    public Task<IActionResult> Labelling(
        string datasetId,
        string version,
        string split,
        [FromBody] LabellingChange change,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
        {
            var source = await viewer.ResolveSplitAsync(datasetId, version, split, ct);
            await writer.SaveAsync(
                source,
                change,
                User.FindFirst("name")?.Value ?? User.Identity?.Name ?? "Unknown",
                ct
            );
            return NoContent();
        });

    [HttpGet("versions/{version}/summary")]
    public Task<IActionResult> Summary(string datasetId, string version, CancellationToken ct) =>
        ExecuteAsync(async () => Ok(await viewer.GetSummaryAsync(datasetId, version, ct)));

    [HttpGet("sources/catalog")]
    public Task<IActionResult> Catalog(
        string datasetId,
        [FromQuery] string? parentVersion,
        CancellationToken ct
    ) => ExecuteAsync(async () => Ok(await drafts.CatalogAsync(datasetId, parentVersion, ct)));

    [HttpPost("versions")]
    public Task<IActionResult> Create(
        string datasetId,
        [FromBody] CreateDatasetDraft request,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
        {
            await drafts.CreateAsync(
                datasetId,
                request,
                User.FindFirst("name")?.Value ?? User.Identity?.Name,
                ct
            );
            return CreatedAtAction(
                nameof(Version),
                new { datasetId, version = request.Version },
                new { request.Version }
            );
        });

    [HttpGet("versions/{version}")]
    public Task<IActionResult> Version(
        string datasetId,
        string version,
        [FromQuery] string? split,
        CancellationToken ct
    ) => ExecuteAsync(async () => Ok(await viewer.GetVersionAsync(datasetId, version, split, ct)));

    [HttpGet("versions/{version}/splits/{split}/images")]
    public Task<IActionResult> Images(
        string datasetId,
        string version,
        string split,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
        {
            var source = await viewer.ResolveSplitAsync(datasetId, version, split, ct);
            var index = await viewer.GetIndexAsync(source, ct);
            return Ok(
                index.Images.Values.Select(image => new
                {
                    image.Id,
                    image.FileName,
                    image.Width,
                    image.Height,
                    image.VideoId,
                    image.VideoName,
                    image.FrameIndex,
                    image.LabelStatus,
                    annotationCount = index.GetAnnotations(image.Id).Count,
                })
            );
        });

    [HttpGet("versions/{version}/splits/{split}/annotations")]
    public Task<IActionResult> Annotations(
        string datasetId,
        string version,
        string split,
        [FromQuery] int? videoId,
        [FromQuery] int? imageId,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
        {
            var source = await viewer.ResolveSplitAsync(datasetId, version, split, ct);
            var index = await viewer.GetIndexAsync(source, ct);
            return Ok(
                index
                    .Images.Values.Where(image =>
                        image.VideoId == videoId && (imageId == null || image.Id == imageId)
                    )
                    .ToDictionary(image => image.Id, image => index.GetAnnotations(image.Id))
            );
        });

    [HttpGet("sources")]
    public Task<IActionResult> Sources(
        string datasetId,
        [FromQuery] string folder,
        [FromQuery] string? cursor,
        CancellationToken ct
    ) => ExecuteAsync(async () => Ok(await viewer.ListSourcesAsync(datasetId, folder, cursor, ct)));

    [HttpGet("sources/video")]
    public Task<IActionResult> Video(
        string datasetId,
        [FromQuery] string fileName,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
            Ok(new { url = await viewer.PreviewVideoAsync(datasetId, fileName, ct) })
        );

    [HttpGet("sources/image")]
    public Task<IActionResult> SourceImage(
        string datasetId,
        [FromQuery] string fileName,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
        {
            var image = await viewer.ReadSourceImageAsync(datasetId, fileName, ct);
            return File(image.Content, image.ContentType);
        });

    [HttpGet("versions/{version}/splits/{split}/image")]
    public Task<IActionResult> Image(
        string datasetId,
        string version,
        string split,
        [FromQuery] string fileName,
        CancellationToken ct
    ) =>
        ExecuteAsync(async () =>
        {
            var source = await viewer.ResolveSplitAsync(datasetId, version, split, ct);
            var image = await viewer.GetImageAsync(source, fileName, ct);
            return File(image.Content, image.ContentType);
        });

    private async Task<IActionResult> ExecuteAsync(Func<Task<IActionResult>> action)
    {
        Response.Headers.CacheControl = "private, no-store";
        try
        {
            return await action();
        }
        catch (DatasetConflictException ex)
        {
            return Conflict(ex.Message);
        }
        catch (RequestFailedException ex) when (ex.Status is 409 or 412)
        {
            return Conflict("The dataset changed or is being updated. Refresh and try again.");
        }
        catch (ArgumentException ex)
        {
            return BadRequest(ex.Message);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ex.Message);
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            return NotFound("Dataset blob not found.");
        }
        catch (JsonException)
        {
            return UnprocessableEntity("Invalid dataset JSON.");
        }
        catch (InvalidOperationException ex)
        {
            return UnprocessableEntity(ex.Message);
        }
    }
}
