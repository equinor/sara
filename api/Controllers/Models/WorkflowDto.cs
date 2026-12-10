using System.Text.Json.Serialization;
using api.Database.Models;
using api.Services;

namespace api.Controllers.Models;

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
        this.ResultJson = workflow.ResultJson;
        this.StartedAt = workflow.StartedAt;
        this.CompletedAt = workflow.CompletedAt;
        this.ErrorMessage = workflow.ErrorMessage;
    }

    public Guid Id { get; set; }
    public Guid AnalysisRunId { get; set; }
    public int StepNumber { get; set; }
    public string WorkflowType { get; set; }
    public WorkflowStatus Status { get; set; }
    public string? ArgoWorkflowName { get; set; }
    public string? ArgoWorkflowUid { get; set; }
    public string? ArgoNodeId { get; set; }
    public Uri? OutputBlobSAS { get; set; }
    public string? ResultJson { get; set; }
    public DateTime? StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string? ErrorMessage { get; set; }
}
