using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace api.Database.Models;

public enum ResultSource
{
    Isar,
    Argo,
}

public class InspectionResult
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public Guid Id { get; set; }

    [Required]
    public Guid InspectionRecordId { get; set; }

    [ForeignKey(nameof(InspectionRecordId))]
    public required InspectionRecord InspectionRecord { get; set; }

    public Guid? WorkflowId { get; set; }

    [ForeignKey(nameof(WorkflowId))]
    public Workflow? Workflow { get; set; }

    [Required]
    public required ResultSource Source { get; set; }

    [Required]
    public required AnalysisTypeEnum AnalysisType { get; set; }

    private DateTime _createdAt = DateTime.UtcNow;

    [Required]
    public DateTime CreatedAt
    {
        get => _createdAt;
        set => _createdAt = value.Kind == DateTimeKind.Utc ? value : value.ToUniversalTime();
    }

    public bool? Detection { get; set; }

    public double? Value { get; set; }

    public string? Unit { get; set; }

    public int? DecimalPlaces { get; set; }

    public float? Confidence { get; set; }

    public string? Warning { get; set; }
}
