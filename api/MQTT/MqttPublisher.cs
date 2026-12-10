using System.Text.Json;
using System.Text.Json.Serialization;
using MQTTnet;

namespace api.MQTT
{
    public interface IMqttPublisherService
    {
        public Task PublishSaraInspectionRecordAvailable(
            SaraInspectionRecordAvailableMessage inspectionRecordAvailableMessage
        );
        public Task PublishSaraVisualizationAvailable(
            SaraVisualizationAvailableMessage visualizationAvailableMessage
        );
        public Task PublishSaraAnalysisResultAvailable(
            SaraAnalysisResultMessage saraAnalysisResultMessage
        );
    }

    public class MqttPublisherService(
        ILogger<MqttService> logger,
        IMqttClient mqttClient,
        MqttPublishQueue publishQueue
    ) : IMqttPublisherService
    {
        private readonly ILogger<MqttService> _logger = logger;

        private readonly IMqttClient _mqttClient = mqttClient;

        private readonly MqttPublishQueue _publishQueue = publishQueue;

        private static readonly JsonSerializerOptions serializerOptions = new()
        {
            Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
        };

        public Task PublishSaraInspectionRecordAvailable(
            SaraInspectionRecordAvailableMessage inspectionRecordAvailableMessage
        ) =>
            PublishAsync(
                "sara/inspection_record_available",
                JsonSerializer.Serialize(inspectionRecordAvailableMessage, serializerOptions)
            );

        public async Task PublishSaraVisualizationAvailable(
            SaraVisualizationAvailableMessage visualizationAvailableMessage
        )
        {
            var payload = JsonSerializer.Serialize(
                visualizationAvailableMessage,
                serializerOptions
            );
            var topic = "sara/visualization_available";
            await PublishAsync(topic, payload);
        }

        public async Task PublishSaraAnalysisResultAvailable(
            SaraAnalysisResultMessage analysisResultMessage
        )
        {
            var payload = JsonSerializer.Serialize(analysisResultMessage, serializerOptions);
            var topic = "sara/analysis_result_available";
            await PublishAsync(topic, payload);
        }

        private async Task PublishAsync(string topic, string payload)
        {
            _logger.LogInformation("Topic: {topic} - Payload to send: \n{payload}", topic, payload);

            // Always enqueue so messages are sent in order, also those held while disconnected
            var message = new MqttApplicationMessageBuilder()
                .WithTopic(topic)
                .WithPayload(payload)
                .Build();
            _publishQueue.Enqueue(message);

            if (!_mqttClient.IsConnected)
            {
                _logger.LogWarning(
                    "MQTT client is not connected. Message on topic '{topic}' is queued and will be sent after reconnecting. Queued messages: {count}",
                    topic,
                    _publishQueue.Count
                );
                return;
            }

            try
            {
                await _publishQueue.FlushAsync();
            }
            catch (Exception ex)
            {
                _logger.LogError(
                    "Could not send MQTT message '{message}' object on topic '{topic}'. {exception}",
                    payload,
                    topic,
                    ex.Message
                );
                return;
            }
        }
    }
}
