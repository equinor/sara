using api.Database.Context;
using api.Database.Models;
using api.MQTT;
using api.Utilities;

namespace api.Services.ResultHandlers.WorkflowResultHandlers;

internal sealed class ThermalReadingResult
{
    public double? Temperature { get; set; }
    public float? Confidence { get; set; }
    public string? Warning { get; set; }
}

public class ThermalReadingResultHandler(
    SaraDbContext context,
    IInspectionRecordService inspectionRecordService,
    IMqttPublisherService mqttPublisherService,
    ITimeseriesService timeseriesService,
    ILogger<ThermalReadingResultHandler> logger
) : IWorkflowResultHandler
{
    public IEnumerable<string> WorkflowTypes => ["thermal-reading"];

    public async Task OnWorkflowCompleted(Workflow workflow)
    {
        var inspectionRecord = await InspectionRecordResolver.GetSingleInspectionRecordOrNull(
            context,
            workflow,
            nameof(ThermalReadingResultHandler),
            logger
        );

        if (inspectionRecord is null)
            return;

        var result = WorkflowResultHandlerHelpers.DeserializeResult<ThermalReadingResult>(
            workflow,
            logger
        );

        var message = new SaraAnalysisResultMessage
        {
            InspectionIds = [inspectionRecord.InspectionId],
            AnalysisGroupId = null,
            WorkflowId = workflow.Id,
            AnalysisRunId = workflow.AnalysisRunId,
            AnalysisId = workflow.AnalysisRun.AnalysisId,
            AnalysisType = nameof(AnalysisTypeEnum.ThermalReading),
        };

        await mqttPublisherService.PublishSaraAnalysisResultAvailable(message);

        await TryUploadTimeseries(workflow, inspectionRecord, result);
    }

    private async Task TryUploadTimeseries(
        Workflow workflow,
        InspectionRecord inspectionRecord,
        ThermalReadingResult? result
    )
    {
        if (result?.Temperature is not { } temperature)
        {
            logger.LogWarning(
                "Skipping thermal-reading timeseries upload for workflow {WorkflowId}: result or temperature is null",
                workflow.Id
            );
            return;
        }

        if (result.Confidence is not { } confidence || confidence <= 0.99)
        {
            logger.LogWarning(
                "Skipping thermal-reading timeseries upload for workflow {WorkflowId}: temperature {Temperature}°C, confidence {Confidence} did not meet threshold (> 0.99)",
                workflow.Id,
                temperature,
                result.Confidence
            );
            return;
        }

        var uploadRequest = new TriggerTimeseriesUploadRequest
        {
            Name =
                $"{inspectionRecord.InstallationCode}_{inspectionRecord.Tag}_{inspectionRecord.InspectionDescription?.Replace(" ", "-")}",
            Facility = inspectionRecord.InstallationCode,
            ExternalId = "",
            Description = "ThermalReading",
            Unit = WorkflowResultParser.TemperatureUnit,
            AssetId = inspectionRecord.InstallationCode,
            Value = temperature,
            Timestamp = inspectionRecord.Timestamp ?? DateTime.UtcNow,
            Step = true,
            Metadata = new Dictionary<string, string>
            {
                { "tag_id", inspectionRecord.Tag ?? "" },
                { "inspection_description", inspectionRecord.InspectionDescription ?? "" },
                { "robot_name", inspectionRecord.RobotName ?? "" },
            },
        };

        await WorkflowResultHandlerHelpers.UploadToTimeseriesAndAssignId(
            inspectionRecordService,
            timeseriesService,
            inspectionRecord,
            uploadRequest,
            workflow,
            logger
        );
    }
}
