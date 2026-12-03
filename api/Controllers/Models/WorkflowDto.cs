using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using api.Database.Models;
using api.Services;
using api.Services.ResultHandlers.WorkflowResultHandlers;

namespace api.Controllers.Models;

public class AnalysisResultDto
{
    public Guid AnalysisId { get; set; }

    public string AnalysisType { get; set; } = "";

    public string? Value { get; set; }

    public string? Unit { get; set; }

    public float? Confidence { get; set; } // As percentage (0-100)

    public string? Warning { get; set; }
}

public class WorkflowDto
{
    [JsonConstructor]
#nullable disable
    public WorkflowDto() { }

#nullable enable

    // A null blobService skips OutputBlobSAS, which only the workflow endpoints expose.
    public WorkflowDto(Workflow workflow, IBlobStorageService? blobService)
    {
        this.Id = workflow.Id;
        this.AnalysisRunId = workflow.AnalysisRunId;
        this.StepNumber = workflow.StepNumber;
        this.WorkflowType = workflow.WorkflowType;
        this.Status = workflow.Status;
        this.ArgoWorkflowName = workflow.ArgoWorkflowName;
        this.ArgoWorkflowUid = workflow.ArgoWorkflowUid;
        this.ArgoNodeId = workflow.ArgoNodeId;
        this.OutputBlobSAS =
            blobService != null && workflow.OutputBlobStorageLocation != null
                ? blobService.TryCreateReadSasUriAsync(workflow.OutputBlobStorageLocation).Result
                : null;
        this.Result = GetAnalysisResultDtoFromResultJson(
            workflow.ResultJson,
            workflow.AnalysisRun.AnalysisId,
            workflow.WorkflowType
        );
        this.ResultJson = workflow.ResultJson;
        this.StartedAt = workflow.StartedAt;
        this.CompletedAt = workflow.CompletedAt;
        this.ErrorMessage = workflow.ErrorMessage;
    }

    private static AnalysisResultDto? GetAnalysisResultDtoFromResultJson(
        string? resultJson,
        Guid analysisId,
        string workflowType
    )
    {
        if (resultJson is null || !WorkflowResultParser.IsSupportedWorkflow(workflowType))
            return null;

        ParsedWorkflowResult workflowResult;
        try
        {
            workflowResult = WorkflowResultParser.Parse(workflowType, resultJson);
        }
        catch (JsonException)
        {
            return null;
        }

        return new AnalysisResultDto
        {
            AnalysisId = analysisId,
            AnalysisType = workflowResult.AnalysisType.ToString(),
            Value = FormatValue(workflowResult),
            Unit = workflowResult.Detection is not null ? "bool [isBreach]" : workflowResult.Unit,
            Confidence = workflowResult.Confidence is { } c ? c * 100f : null,
            Warning = workflowResult.Warning,
        };
    }

    // Preserves the string formatting clients received before results were persisted.
    private static string? FormatValue(ParsedWorkflowResult workflowResult) =>
        workflowResult switch
        {
            { Detection: { } d } => d.ToString(),
            { Value: { } v, AnalysisType: AnalysisTypeEnum.CLOE } => v.ToString(
                "F5",
                CultureInfo.InvariantCulture
            ),
            { Value: { } v } => v.ToString("F2", CultureInfo.InvariantCulture),
            _ => null,
        };

    public Guid Id { get; set; }
    public Guid AnalysisRunId { get; set; }
    public int StepNumber { get; set; }
    public string WorkflowType { get; set; }
    public WorkflowStatus Status { get; set; }
    public string? ArgoWorkflowName { get; set; }
    public string? ArgoWorkflowUid { get; set; }
    public string? ArgoNodeId { get; set; }
    public Uri? OutputBlobSAS { get; set; }
    public AnalysisResultDto? Result { get; set; }
    public string? ResultJson { get; set; }
    public DateTime? StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string? ErrorMessage { get; set; }
}
