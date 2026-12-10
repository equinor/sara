using System.Collections.Concurrent;
using MQTTnet;

namespace api.MQTT
{
    /// <summary>
    ///     In-memory FIFO queue of outgoing MQTT messages. Messages are held while the client
    ///     is disconnected and sent in order once it is connected again.
    /// </summary>
    public sealed class MqttPublishQueue(ILogger<MqttPublishQueue> logger, IMqttClient mqttClient)
        : IDisposable
    {
        private readonly ConcurrentQueue<MqttApplicationMessage> _pendingMessages = new();
        private readonly SemaphoreSlim _flushLock = new(1, 1);

        public int Count => _pendingMessages.Count;

        public void Enqueue(MqttApplicationMessage message) => _pendingMessages.Enqueue(message);

        /// <summary>
        ///     Publishes queued messages in order while the client is connected. A message is only
        ///     removed from the queue once it has been published successfully.
        /// </summary>
        public async Task FlushAsync(CancellationToken cancellationToken = default)
        {
            await _flushLock.WaitAsync(cancellationToken);
            try
            {
                while (mqttClient.IsConnected && _pendingMessages.TryPeek(out var message))
                {
                    try
                    {
                        await mqttClient.PublishAsync(message, cancellationToken);
                    }
                    catch (OperationCanceledException)
                        when (cancellationToken.IsCancellationRequested)
                    {
                        throw;
                    }
                    catch (Exception ex)
                    {
                        logger.LogError(
                            "Could not send MQTT message '{message}' on topic '{topic}'. It will be retried after reconnecting. {exception}",
                            message.ConvertPayloadToString(),
                            message.Topic,
                            ex.Message
                        );
                        return;
                    }

                    _pendingMessages.TryDequeue(out _);
                    logger.LogInformation(
                        "Message sent: \n{payload}",
                        message.ConvertPayloadToString()
                    );
                }
            }
            finally
            {
                _flushLock.Release();
            }
        }

        public void Dispose() => _flushLock.Dispose();
    }
}
