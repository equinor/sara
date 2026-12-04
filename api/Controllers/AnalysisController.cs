using api.Configurations;
using api.Controllers.Models;
using api.Database.Models;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace api.Controllers;

[ApiController]
[Route("analysis")]
public class AnalysisController(
    ILogger<AnalysisController> logger,
    IAnalysisService analysisService,
    IAnalysisTriggerService analysisTriggerService,
    IBlobStorageService blobStorageService,
    IOptions<AnalysisOptions> analysisOptions
) : ControllerBase
{
    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [ProducesResponseType(typeof(PagedResponse<AnalysisDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<PagedResponse<AnalysisDto>>> GetAll(
        [FromQuery] AnalysisParameters parameters
    )
    {
        if (
            parameters.CreatedSince is { } createdSince
            && parameters.CreatedUntil is { } createdUntil
            && createdSince.ToUniversalTime() > createdUntil.ToUniversalTime()
        )
        {
            return BadRequest("CreatedSince must be earlier than or equal to CreatedUntil");
        }

        try
        {
            var page = await analysisService.GetAnalyses(parameters);
            var pageDtos = page.Select(
                    (p) => new AnalysisDto(p, blobStorageService, analysisOptions.Value)
                )
                .ToList();
            return Ok(
                new PagedResponse<AnalysisDto>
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
            logger.LogError(e, "Error during GET of analyses");
            throw;
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("id/{id:guid}")]
    [ProducesResponseType(typeof(Analysis), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<AnalysisDto>> GetById([FromRoute] Guid id)
    {
        try
        {
            var analysis = await analysisService.ReadById(id);
            if (analysis is null)
            {
                return NotFound($"Could not find analysis with id {id}");
            }
            var analysisDto = new AnalysisDto(analysis, blobStorageService, analysisOptions.Value);
            return Ok(analysisDto);
        }
        catch (Exception e) when (e is not InstallationAccessException)
        {
            logger.LogError(e, "Error during GET of analysis by id");
            throw;
        }
    }

    [HttpPost]
    [Authorize(Policy = InstallationAccess.AdminPolicy)]
    [Route("id/{id:guid}/rerun")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Rerun([FromRoute] Guid id)
    {
        try
        {
            await analysisTriggerService.RerunAnalysis(id);
            return Accepted();
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ex.Message);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ex.Message);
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
            await analysisService.Delete(id);
            return NoContent();
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ex.Message);
        }
    }

    [HttpGet]
    [Authorize(Policy = InstallationAccess.ObserverPolicy)]
    [Route("available")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<ActionResult<List<string>>> GetAvailableAnalyses()
    {
        try
        {
            var availableAnalyses = await analysisService.GetAvailableAnalyses();
            return Ok(availableAnalyses);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Error during GET of available analyses");
            throw;
        }
    }
}
