using api.Database.Models;

namespace api.Controllers.Models;

public class InspectionResultDto(InspectionResult result)
{
    public Guid Id { get; set; } = result.Id;
    public Guid InspectionRecordId { get; set; } = result.InspectionRecordId;
    public Guid? WorkflowId { get; set; } = result.WorkflowId;
    public ResultSource Source { get; set; } = result.Source;
    public AnalysisTypeEnum AnalysisType { get; set; } = result.AnalysisType;
    public DateTime CreatedAt { get; set; } = result.CreatedAt;
    public bool? Detection { get; set; } = result.Detection;
    public double? Value { get; set; } = result.Value;
    public string? Unit { get; set; } = result.Unit;
    public int? DecimalPlaces { get; set; } = result.DecimalPlaces;
    public float? Confidence { get; set; } = result.Confidence;
    public string? Warning { get; set; } = result.Warning;
}
