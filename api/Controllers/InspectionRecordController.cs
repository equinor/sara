using System.Text.Json;
using api.Configurations;
using api.Controllers.Models;
using api.Database.Models;
using api.Services;
using api.Utilities;
using Azure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace api.Controllers;

[ApiController]
[Route("inspection-record")]
public class InspectionRecordController(
    ILogger<InspectionRecordController> logger,
    IInspectionRecordService inspectionRecordService,
    IThermalImageService thermalImageService,
    IBlobStorageService blobStorageService,
    IOptions<AnalysisOptions> analysisOptions
) : ControllerBase
{
    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [ProducesResponseType(typeof(PagedResponse<InspectionRecord>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<PagedResponse<InspectionRecordDto>>> GetAll(
        [FromQuery] InspectionRecordParameters parameters
    )
    {
        if (
            parameters.MinCreationTime is { } minCreationTime
            && parameters.MaxCreationTime is { } maxCreationTime
            && minCreationTime.ToUniversalTime() > maxCreationTime.ToUniversalTime()
        )
        {
            return BadRequest("MinCreationTime must be earlier than or equal to MaxCreationTime");
        }

        try
        {
            var page = await inspectionRecordService.GetInspectionRecords(parameters);

            var pageDtos = page.Select(
                    (record) =>
                        new InspectionRecordDto(record, blobStorageService, analysisOptions.Value)
                )
                .ToList();

            return Ok(
                new PagedResponse<InspectionRecordDto>
                {
                    Items = pageDtos,
                    PageNumber = page.CurrentPage,
                    PageSize = page.PageSize,
                    TotalCount = page.TotalCount,
                    TotalPages = page.TotalPages,
                }
            );
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error during GET of inspection records");
            throw;
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("filter-options")]
    [ProducesResponseType(typeof(InspectionRecordFilterOptions), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<InspectionRecordFilterOptions>> GetFilterOptions()
    {
        try
        {
            var options = await inspectionRecordService.GetFilterOptions();
            return Ok(options);
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error during GET of inspection record filter options");
            throw;
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("stid-tags")]
    [ProducesResponseType(typeof(List<string>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<List<string>>> GetAllSTIDTags(
        [FromQuery] InspectionRecordStidParameters parameters
    )
    {
        try
        {
            var tags = await inspectionRecordService.GetStidTags(parameters);

            return Ok(tags);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Error during GET of STID tags in inspection records");
            throw;
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("id/{id:guid}")]
    [ProducesResponseType(typeof(InspectionRecord), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<InspectionRecordDto>> GetById([FromRoute] Guid id)
    {
        try
        {
            var record = await inspectionRecordService.ReadById(id);
            if (record is null)
            {
                return NotFound($"Could not find inspection record with id {id}");
            }
            var recordDto = new InspectionRecordDto(
                record,
                blobStorageService,
                analysisOptions.Value
            );
            return Ok(recordDto);
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error during GET of inspection record by id");
            throw;
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("inspection-id/{inspectionId}")]
    [ProducesResponseType(typeof(InspectionRecord), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<InspectionRecordDto>> GetByInspectionId(
        [FromRoute] string inspectionId
    )
    {
        inspectionId = Sanitize.SanitizeUserInput(inspectionId);
        try
        {
            var record = await inspectionRecordService.ReadByInspectionId(inspectionId);
            if (record is null)
            {
                return NotFound(
                    $"Could not find inspection record with inspection id {inspectionId}"
                );
            }
            var recordDto = new InspectionRecordDto(
                record,
                blobStorageService,
                analysisOptions.Value
            );
            return Ok(recordDto);
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error during GET of inspection record by inspection id");
            throw;
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("inspection-id/{inspectionId}/visualization-location")]
    [ProducesResponseType(typeof(BlobStorageLocation), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<BlobStorageLocation>> GetVisualizationLocation(
        [FromRoute] string inspectionId
    )
    {
        inspectionId = Sanitize.SanitizeUserInput(inspectionId);
        try
        {
            var record = await inspectionRecordService.ReadByInspectionId(inspectionId);
            if (record is null)
            {
                return NotFound(
                    $"Could not find inspection record with inspection id {inspectionId}"
                );
            }

            var visualizationWorkflow = VisualizationWorkflows.FindLatest(record);

            if (visualizationWorkflow is null)
            {
                return NotFound(
                    $"No visualization workflow found for inspection id {inspectionId}"
                );
            }

            return visualizationWorkflow.Status switch
            {
                WorkflowStatus.Succeeded
                    when visualizationWorkflow.OutputBlobStorageLocation is not null => Ok(
                    visualizationWorkflow.OutputBlobStorageLocation
                ),
                WorkflowStatus.Succeeded => StatusCode(
                    StatusCodes.Status500InternalServerError,
                    "Visualization workflow succeeded but produced no output blob location."
                ),
                WorkflowStatus.Pending => StatusCode(
                    StatusCodes.Status202Accepted,
                    "Visualization workflow has not started."
                ),
                WorkflowStatus.InProgress => StatusCode(
                    StatusCodes.Status202Accepted,
                    "Visualization workflow is in progress."
                ),
                WorkflowStatus.Failed => StatusCode(
                    StatusCodes.Status422UnprocessableEntity,
                    "Visualization workflow failed."
                ),
                _ => StatusCode(
                    StatusCodes.Status500InternalServerError,
                    "Unknown visualization workflow status."
                ),
            };
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error fetching visualization location for inspection id");
            return StatusCode(StatusCodes.Status500InternalServerError, "Internal server error");
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("thermal")]
    [ProducesResponseType(typeof(PagedResponse<InspectionRecord>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<PagedResponse<InspectionRecord>>> GetThermalInspectionRecords(
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20
    )
    {
        try
        {
            var page = await inspectionRecordService.GetInspectionRecordsBySourceAnalysisType(
                AnalysisTypeEnum.ThermalReading,
                pageNumber,
                pageSize
            );
            return Ok(
                new PagedResponse<InspectionRecord>
                {
                    Items = page,
                    PageNumber = page.CurrentPage,
                    PageSize = page.PageSize,
                    TotalCount = page.TotalCount,
                    TotalPages = page.TotalPages,
                }
            );
        }
        catch (Exception e)
        {
            logger.LogError(e, "Error during GET of thermal inspection records");
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                "An error occurred while retrieving thermal inspection records"
            );
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("fencilla")]
    [ProducesResponseType(typeof(PagedResponse<InspectionRecord>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<PagedResponse<InspectionRecord>>> GetFencillaInspectionRecords(
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20
    )
    {
        try
        {
            var page = await inspectionRecordService.GetInspectionRecordsBySourceAnalysisType(
                AnalysisTypeEnum.Fencilla,
                pageNumber,
                pageSize
            );
            return Ok(
                new PagedResponse<InspectionRecord>
                {
                    Items = page,
                    PageNumber = page.CurrentPage,
                    PageSize = page.PageSize,
                    TotalCount = page.TotalCount,
                    TotalPages = page.TotalPages,
                }
            );
        }
        catch (Exception e)
        {
            logger.LogError(e, "Error during GET of fencilla inspection records");
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                "An error occurred while retrieving fencilla inspection records"
            );
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("id/{id:guid}/preview")]
    [ProducesResponseType(typeof(InspectionRecordPreviewDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<InspectionRecordPreviewDto>> GetPreview([FromRoute] Guid id)
    {
        try
        {
            var record = await inspectionRecordService.ReadById(id);
            if (record is null)
                return NotFound($"Could not find inspection record with id {id}");

            var mediaType = ResolvePreviewMediaType(record.InspectionType);
            if (mediaType is null)
                return NotFound(
                    $"Preview is not supported for inspection type '{record.InspectionType ?? "unknown"}'"
                );

            if (!HasValidBlobLocation(record.BlobStorageLocation))
                return NotFound("The inspection record does not have a valid blob location");

            var expiresAt = DateTimeOffset.UtcNow.Add(BlobStorageService.SasLifetime);
            var contentType = InferPreviewContentType(record.BlobStorageLocation.BlobName);
            var previewUrl = await blobStorageService.TryCreateReadSasUriAsync(
                record.BlobStorageLocation,
                contentDisposition: "inline",
                contentType: contentType
            );
            if (previewUrl is null)
                return NotFound("Preview is unavailable for this inspection record");

            return Ok(new InspectionRecordPreviewDto(previewUrl, mediaType, expiresAt));
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error retrieving preview for inspection record {Id}", id);
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                "An error occurred while retrieving the preview"
            );
        }
    }

    private static string? ResolvePreviewMediaType(string? inspectionType) =>
        inspectionType?.Trim().ToLowerInvariant() switch
        {
            "image" => "Image",
            "video" => "Video",
            _ => null,
        };

    private static bool HasValidBlobLocation(BlobStorageLocation? location) =>
        location is not null
        && !string.IsNullOrWhiteSpace(location.StorageAccount)
        && !string.IsNullOrWhiteSpace(location.BlobContainer)
        && !string.IsNullOrWhiteSpace(location.BlobName);

    private static string? InferPreviewContentType(string blobName) =>
        Path.GetExtension(blobName).ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" => "image/jpeg",
            ".png" => "image/png",
            ".webp" => "image/webp",
            ".gif" => "image/gif",
            ".bmp" => "image/bmp",
            ".mp4" or ".m4v" => "video/mp4",
            ".webm" => "video/webm",
            ".mov" => "video/quicktime",
            _ => null,
        };

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("id/{id:guid}/measurement")]
    [ProducesResponseType(typeof(InspectionMeasurementDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<InspectionMeasurementDto>> GetMeasurement(
        [FromRoute] Guid id,
        CancellationToken cancellationToken
    )
    {
        try
        {
            var record = await inspectionRecordService.ReadById(id);
            if (record is null)
                return NotFound($"Could not find inspection record with id {id}");

            // Records created before results were persisted only have the blob.
            var stored = record
                .Results.Where(r =>
                    r.AnalysisType == AnalysisTypeEnum.InspectionValue && r.Value is not null
                )
                .MaxBy(r => r.CreatedAt);
            if (stored is not null)
                return Ok(
                    new InspectionMeasurementDto(
                        stored.Value!.Value,
                        stored.Unit ?? "",
                        stored.DecimalPlaces
                    )
                );

            if (
                !string.Equals(
                    Path.GetExtension(record.BlobStorageLocation.BlobName),
                    ".json",
                    StringComparison.OrdinalIgnoreCase
                )
            )
                return NotFound("The inspection does not have a JSON measurement");

            using var stream = await blobStorageService.DownloadBlobAsync(
                record.BlobStorageLocation
            );
            using var document = await JsonDocument.ParseAsync(
                stream,
                cancellationToken: cancellationToken
            );
            return Ok(ParseMeasurement(document.RootElement));
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            logger.LogWarning(ex, "Measurement blob not found for inspection record {Id}", id);
            return NotFound("The measurement blob could not be found in storage");
        }
        catch (JsonException ex)
        {
            logger.LogWarning(ex, "Invalid measurement JSON for inspection record {Id}", id);
            return UnprocessableEntity("The inspection blob does not contain a valid measurement");
        }
        catch (Exception ex)
            when (ex is not OperationCanceledException and not InstallationAccessException)
        {
            logger.LogError(ex, "Error retrieving measurement for inspection record {Id}", id);
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                "An error occurred while retrieving the measurement"
            );
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("id/{id:guid}/thermal-image")]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult> GetThermalImage([FromRoute] Guid id)
    {
        try
        {
            var record = await inspectionRecordService.ReadById(id);
            if (record is null)
            {
                return NotFound($"Could not find inspection record with id {id}");
            }

            var preprocessedLocation = FindLatestWorkflowInputBlobLocation(
                record,
                AnalysisTypeEnum.ThermalReading,
                out var notFoundMessage
            );
            if (preprocessedLocation is null)
            {
                return NotFound(notFoundMessage);
            }

            var result = await thermalImageService.GetThermalImageDataAsync(preprocessedLocation);

            Response.Headers["X-Image-Width"] = result.Width.ToString();
            Response.Headers["X-Image-Height"] = result.Height.ToString();
            Response.Headers["X-Temperature-Min"] = result.MinTemperature.ToString(
                "G9",
                System.Globalization.CultureInfo.InvariantCulture
            );
            Response.Headers["X-Temperature-Max"] = result.MaxTemperature.ToString(
                "G9",
                System.Globalization.CultureInfo.InvariantCulture
            );
            Response.Headers.Append(
                "Access-Control-Expose-Headers",
                "X-Image-Width, X-Image-Height, X-Temperature-Min, X-Temperature-Max"
            );

            return File(result.FloatBytes, "application/octet-stream");
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            logger.LogWarning(
                ex,
                "Preprocessed thermal image blob not found for inspection record {Id}",
                id
            );
            return NotFound("The preprocessed thermal image blob could not be found in storage");
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error generating thermal image for inspection record {Id}", id);
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                "An error occurred while generating the thermal image"
            );
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("id/{id:guid}/fencilla-image")]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult> GetFencillaImage([FromRoute] Guid id)
    {
        try
        {
            var record = await inspectionRecordService.ReadById(id);
            if (record is null)
            {
                return NotFound($"Could not find inspection record with id {id}");
            }

            var sourceLocation = FindLatestWorkflowInputBlobLocation(
                record,
                AnalysisTypeEnum.Fencilla,
                out var notFoundMessage
            );
            if (sourceLocation is null)
            {
                return NotFound(notFoundMessage);
            }

            using var stream = await blobStorageService.DownloadBlobAsync(sourceLocation);
            return File(stream.ToArray(), "image/jpeg");
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            logger.LogWarning(
                ex,
                "Preprocessed fencilla image blob not found for inspection record {Id}",
                id
            );
            return NotFound("The preprocessed fencilla image blob could not be found in storage");
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error retrieving fencilla image for inspection record {Id}", id);
            return StatusCode(
                StatusCodes.Status500InternalServerError,
                "An error occurred while retrieving the fencilla image"
            );
        }
    }

    private static InspectionMeasurementDto ParseMeasurement(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
            throw new JsonException("Expected a measurement object");

        if (
            !root.TryGetProperty("value", out var value)
            || value.ValueKind != JsonValueKind.Number
            || !value.TryGetDouble(out var number)
            || !double.IsFinite(number)
        )
            throw new JsonException("Expected a finite numeric value");

        if (!root.TryGetProperty("unit", out var unit) || unit.ValueKind != JsonValueKind.String)
            throw new JsonException("Expected a string unit");

        int? decimalPlaces =
            root.TryGetProperty("decimal_places", out var places)
            && places.ValueKind == JsonValueKind.Number
            && places.TryGetInt32(out var parsedPlaces)
            && parsedPlaces >= 0
                ? parsedPlaces
                : null;

        return new InspectionMeasurementDto(number, unit.GetString()!, decimalPlaces);
    }

    private static BlobStorageLocation? FindLatestWorkflowInputBlobLocation(
        InspectionRecord record,
        AnalysisTypeEnum sourceAnalysisType,
        out string? notFoundMessage
    )
    {
        var workflow = record.FindLatestWorkflow(sourceAnalysisType);

        if (workflow is null)
        {
            notFoundMessage =
                $"No {sourceAnalysisType} workflow found for inspection record {record.Id}";
            return null;
        }

        if (
            workflow.InputBlobStorageLocations is null
            || workflow.InputBlobStorageLocations.Count == 0
        )
        {
            notFoundMessage =
                $"{sourceAnalysisType} workflow has no input blob location for inspection record {record.Id}";
            return null;
        }

        notFoundMessage = null;
        return workflow.InputBlobStorageLocations[0];
    }

    [HttpPost]
    [Authorize(Policy = InstallationAccess.AdminPolicy)]
    [ProducesResponseType(typeof(InspectionRecord), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<InspectionRecord>> Create(
        [FromBody] CreateInspectionRecordRequest request
    )
    {
        if (request.AnalysisGroup is not null)
        {
            request.AnalysisGroup.AnalysisGroupAnalyses = Sanitize.SanitizeUserInput(
                request.AnalysisGroup.AnalysisGroupAnalyses
            );
        }

        try
        {
            var created = await inspectionRecordService.CreateAndTrigger(request);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(ex.Message);
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error creating inspection record");
            throw;
        }
    }

    [HttpDelete]
    [Authorize(Policy = InstallationAccess.AdminPolicy)]
    [Route("id/{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete([FromRoute] Guid id)
    {
        try
        {
            await inspectionRecordService.Delete(id);
            return NoContent();
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ex.Message);
        }
    }

    [HttpPost]
    [Authorize(Policy = InstallationAccess.AdminPolicy)]
    [Route("id/{id:guid}/analyses")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<IActionResult> AddAnalysis(
        [FromRoute] Guid id,
        [FromBody] AddAnalysisRequest request
    )
    {
        try
        {
            await inspectionRecordService.AddAnalysis(id, request.AnalysisName);
            return AcceptedAtAction(nameof(GetById), new { id }, null);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ex.Message);
        }
        catch (WorkflowTriggerFailedException ex)
        {
            logger.LogError(ex, "Upstream workflow trigger failed for inspection record {Id}", id);
            return StatusCode(StatusCodes.Status502BadGateway, ex.Message);
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(ex.Message);
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error adding analysis to inspection record");
            throw;
        }
    }
}

public class AddAnalysisRequest
{
    public required AnalysisTypeEnum AnalysisName { get; set; }
}
