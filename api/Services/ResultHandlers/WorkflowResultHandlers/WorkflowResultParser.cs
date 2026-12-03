using System.Text.Json;
using api.Database.Models;

namespace api.Services.ResultHandlers.WorkflowResultHandlers;

public sealed record ParsedWorkflowResult(
    AnalysisTypeEnum AnalysisType,
    bool? Detection = null,
    double? Value = null,
    string? Unit = null,
    float? Confidence = null,
    string? Warning = null
);

public static class WorkflowResultParser
{
    public const string TemperatureUnit = "°C";

    // Oil level is stored as a 0–1 fraction; clients render it as a percentage.
    public const string OilLevelUnit = "";

    public static bool IsSupportedWorkflow(string workflowType) =>
        workflowType.ToLowerInvariant() is "fencilla" or "cloe" or "thermal-reading";

    public static ParsedWorkflowResult Parse(string workflowType, string resultJson) =>
        workflowType.ToLowerInvariant() switch
        {
            "fencilla" => ParseFencilla(resultJson),
            "cloe" => ParseCloe(resultJson),
            "thermal-reading" => ParseThermalReading(resultJson),
            _ => throw new ArgumentException(
                $"Workflow type '{workflowType}' does not produce a result",
                nameof(workflowType)
            ),
        };

    private static ParsedWorkflowResult ParseFencilla(string json)
    {
        var r = Deserialize<FencillaResult>(json);
        return new ParsedWorkflowResult(
            AnalysisTypeEnum.Fencilla,
            Detection: r.IsBreak,
            Confidence: r.Confidence,
            Warning: r.IsBreak ? "Breach detected" : r.Warning
        );
    }

    private static ParsedWorkflowResult ParseCloe(string json)
    {
        var r = Deserialize<CLOEResult>(json);
        return new ParsedWorkflowResult(
            AnalysisTypeEnum.CLOE,
            Value: r.OilLevel,
            Unit: OilLevelUnit,
            Confidence: r.Confidence,
            Warning: r.Warning
        );
    }

    private static ParsedWorkflowResult ParseThermalReading(string json)
    {
        var r = Deserialize<ThermalReadingResult>(json);
        return new ParsedWorkflowResult(
            AnalysisTypeEnum.ThermalReading,
            Value: r.Temperature,
            Unit: TemperatureUnit,
            Confidence: r.Confidence,
            Warning: r.Warning
        );
    }

    private static T Deserialize<T>(string json)
        where T : class =>
        JsonSerializer.Deserialize<T>(json, WorkflowResultHandlerHelpers.JsonOptions)
        ?? throw new JsonException("Result JSON is null");
}
