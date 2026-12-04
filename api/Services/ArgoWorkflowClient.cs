using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using k8s;
using k8s.Autorest;
using k8s.Models;

namespace api.Services;

/// <summary>Identifies an Argo Workflow created in Kubernetes.</summary>
public record CreatedArgoWorkflow(string Name, string Uid);

/// <summary>
/// Contains the current SARA-managed workflows and the Kubernetes resource version they represent.
/// </summary>
public record ArgoWorkflowSnapshot(
    IReadOnlyList<ArgoWorkflowResource> Items,
    string ResourceVersion
);

/// <summary>Creates, lists, and watches SARA-managed Argo Workflows in Kubernetes.</summary>
public interface IArgoWorkflowClient
{
    /// <summary>Creates a generated Argo Workflow.</summary>
    Task<CreatedArgoWorkflow> CreateWorkflowAsync(
        ArgoWorkflowResource workflow,
        CancellationToken cancellationToken = default
    );

    /// <summary>Acknowledges a workflow after its final state and results are persisted.</summary>
    Task MarkWorkflowReconciledAsync(
        ArgoObjectMetadata metadata,
        CancellationToken cancellationToken
    );

    /// <summary>Lists unacknowledged SARA-managed workflows and their resource version.</summary>
    Task<ArgoWorkflowSnapshot> ListWorkflowsAsync(CancellationToken cancellationToken);

    /// <summary>Lists Argo workflows in the configured namespace matching a label selector.</summary>
    Task<IReadOnlyList<ArgoWorkflowResource>> ListWorkflowsByLabelSelectorAsync(
        string labelSelector,
        CancellationToken cancellationToken = default
    );

    /// <summary>
    /// Opens a streaming Kubernetes watch for SARA-managed workflows. The stream emits each
    /// workflow resource when it changes after the supplied resource version and remains open
    /// until Kubernetes closes the connection, an error occurs, or cancellation is requested.
    /// </summary>
    IAsyncEnumerable<ArgoWorkflowResource> WatchWorkflowsAsync(
        string resourceVersion,
        CancellationToken cancellationToken
    );
}

/// <summary>
/// Uses the Kubernetes custom objects API to manage Argo Workflow resources for SARA.
/// </summary>
public class ArgoWorkflowClient(IKubernetes kubernetes, IConfiguration configuration)
    : IArgoWorkflowClient
{
    public const string ManagedByLabel = "app.kubernetes.io/managed-by";
    public const string AnalysisRunIdLabel = "sara.equinor.com/analysis-run-id";
    public const string ReconciledLabel = "sara.equinor.com/reconciled";
    private const string Group = "argoproj.io";
    private const string Version = "v1alpha1";
    private const string Plural = "workflows";
    private const string LabelSelector =
        ManagedByLabel + "=sara," + AnalysisRunIdLabel + "," + ReconciledLabel + "!=true";
    private readonly string _namespace = configuration["ArgoWorkflowsNamespace"]
        ?? throw new InvalidOperationException("ArgoWorkflowsNamespace is not configured");

    /// <inheritdoc />
    public async Task<CreatedArgoWorkflow> CreateWorkflowAsync(
        ArgoWorkflowResource workflowResource,
        CancellationToken cancellationToken = default
    )
    {
        ArgoWorkflowResource created;
        try
        {
            created =
                await kubernetes.CustomObjects.CreateNamespacedCustomObjectAsync<ArgoWorkflowResource>(
                    workflowResource,
                    Group,
                    Version,
                    _namespace,
                    Plural,
                    cancellationToken: cancellationToken
                );
        }
        catch (HttpOperationException ex)
            when (ex.Response?.StatusCode == System.Net.HttpStatusCode.Conflict)
        {
            created =
                await kubernetes.CustomObjects.GetNamespacedCustomObjectAsync<ArgoWorkflowResource>(
                    Group,
                    Version,
                    _namespace,
                    Plural,
                    workflowResource.Metadata.Name
                        ?? throw new InvalidOperationException("Workflow has no name"),
                    cancellationToken
                );
        }
        return new CreatedArgoWorkflow(
            created.Metadata.Name
                ?? throw new InvalidOperationException("Created Workflow has no name"),
            created.Metadata.Uid
                ?? throw new InvalidOperationException("Created Workflow has no UID")
        );
    }

    /// <inheritdoc />
    public async Task MarkWorkflowReconciledAsync(
        ArgoObjectMetadata metadata,
        CancellationToken cancellationToken
    )
    {
        // Preconditions prevent acknowledging a replacement or a newer, unreconciled state.
        var patch = new V1Patch(
            JsonSerializer.Serialize(
                new
                {
                    metadata = new
                    {
                        uid = metadata.Uid
                            ?? throw new InvalidOperationException("Workflow has no UID"),
                        resourceVersion = metadata.ResourceVersion
                            ?? throw new InvalidOperationException(
                                "Workflow has no resource version"
                            ),
                        labels = new Dictionary<string, string> { [ReconciledLabel] = "true" },
                    },
                }
            ),
            V1Patch.PatchType.MergePatch
        );
        await kubernetes.CustomObjects.PatchNamespacedCustomObjectAsync<ArgoWorkflowResource>(
            patch,
            Group,
            Version,
            _namespace,
            Plural,
            metadata.Name ?? throw new InvalidOperationException("Workflow has no name"),
            cancellationToken: cancellationToken
        );
    }

    /// <inheritdoc />
    public async Task<ArgoWorkflowSnapshot> ListWorkflowsAsync(CancellationToken cancellationToken)
    {
        var list = await kubernetes.CustomObjects.ListNamespacedCustomObjectAsync<ArgoWorkflowList>(
            Group,
            Version,
            _namespace,
            Plural,
            labelSelector: LabelSelector,
            cancellationToken: cancellationToken
        );
        return new ArgoWorkflowSnapshot(list.Items, list.Metadata.ResourceVersion ?? "0");
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<ArgoWorkflowResource>> ListWorkflowsByLabelSelectorAsync(
        string labelSelector,
        CancellationToken cancellationToken = default
    )
    {
        var list = await kubernetes.CustomObjects.ListNamespacedCustomObjectAsync<ArgoWorkflowList>(
            Group,
            Version,
            _namespace,
            Plural,
            labelSelector: labelSelector,
            cancellationToken: cancellationToken
        );
        return list.Items;
    }

    /// <inheritdoc />
    public async IAsyncEnumerable<ArgoWorkflowResource> WatchWorkflowsAsync(
        string resourceVersion,
        [EnumeratorCancellation] CancellationToken cancellationToken
    )
    {
        var response =
            kubernetes.CustomObjects.ListNamespacedCustomObjectWithHttpMessagesAsync<ArgoWorkflowList>(
                Group,
                Version,
                _namespace,
                Plural,
                labelSelector: LabelSelector,
                resourceVersion: resourceVersion,
                watch: true,
                cancellationToken: cancellationToken
            );
#pragma warning disable CS0618 // KubernetesClient 19 exposes custom-object watches through this API.
        await foreach (
            var watchEvent in response.WatchAsync<ArgoWorkflowResource, ArgoWorkflowList>(
                cancellationToken: cancellationToken
            )
        )
#pragma warning restore CS0618
        {
            if (watchEvent.Item1 == WatchEventType.Error)
            {
                throw new ArgoWorkflowWatchException(
                    watchEvent.Item2.Code,
                    watchEvent.Item2.Message ?? "Kubernetes Workflow watch returned an error"
                );
            }
            watchEvent.Item2.IsDeleted = watchEvent.Item1 == WatchEventType.Deleted;
            yield return watchEvent.Item2;
        }
    }
}

public class ArgoWorkflowResource
{
    [JsonIgnore]
    public bool IsDeleted { get; set; }

    [JsonPropertyName("apiVersion")]
    public string ApiVersion { get; set; } = "argoproj.io/v1alpha1";

    [JsonPropertyName("kind")]
    public string Kind { get; set; } = "Workflow";

    [JsonPropertyName("metadata")]
    public ArgoObjectMetadata Metadata { get; set; } = new();

    [JsonPropertyName("spec")]
    public ArgoWorkflowSpec? Spec { get; set; }

    [JsonPropertyName("status")]
    public ArgoWorkflowStatus? Status { get; set; }

    [JsonPropertyName("code")]
    public int? Code { get; set; }

    [JsonPropertyName("message")]
    public string? Message { get; set; }
}

public class ArgoWorkflowList
{
    [JsonPropertyName("metadata")]
    public ArgoObjectMetadata Metadata { get; set; } = new();

    [JsonPropertyName("items")]
    public List<ArgoWorkflowResource> Items { get; set; } = [];
}

public class ArgoObjectMetadata
{
    [JsonPropertyName("name")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Name { get; set; }

    [JsonPropertyName("generateName")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? GenerateName { get; set; }

    [JsonPropertyName("uid")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Uid { get; set; }

    [JsonPropertyName("resourceVersion")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? ResourceVersion { get; set; }

    [JsonPropertyName("creationTimestamp")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTime? CreationTimestamp { get; set; }

    [JsonPropertyName("labels")]
    public Dictionary<string, string> Labels { get; set; } = [];
}

public class ArgoWorkflowWatchException(int? statusCode, string message) : Exception(message)
{
    public int? StatusCode { get; } = statusCode;
}

public class ArgoWorkflowSpec
{
    [JsonPropertyName("entrypoint")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Entrypoint { get; set; }

    [JsonPropertyName("workflowTemplateRef")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ArgoWorkflowTemplateRef? WorkflowTemplateRef { get; set; }

    [JsonPropertyName("arguments")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ArgoArguments? Arguments { get; set; }

    [JsonPropertyName("templates")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public List<ArgoTemplate>? Templates { get; set; }
}

public class ArgoWorkflowTemplateRef
{
    [JsonPropertyName("name")]
    public required string Name { get; set; }
}

public class ArgoTemplate
{
    [JsonPropertyName("name")]
    public required string Name { get; set; }

    [JsonPropertyName("dag")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ArgoDag? Dag { get; set; }
}

public class ArgoDag
{
    [JsonPropertyName("tasks")]
    public List<ArgoDagTask> Tasks { get; set; } = [];
}

public class ArgoDagTask
{
    [JsonPropertyName("name")]
    public required string Name { get; set; }

    [JsonPropertyName("templateRef")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ArgoTemplateRef? TemplateRef { get; set; }

    [JsonPropertyName("arguments")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ArgoArguments? Arguments { get; set; }

    [JsonPropertyName("depends")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Depends { get; set; }

    [JsonPropertyName("when")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? When { get; set; }
}

public class ArgoTemplateRef
{
    [JsonPropertyName("name")]
    public required string Name { get; set; }

    [JsonPropertyName("template")]
    public required string Template { get; set; }
}

public class ArgoArguments
{
    [JsonPropertyName("parameters")]
    public List<ArgoParameter> Parameters { get; set; } = [];
}

public class ArgoParameter
{
    [JsonPropertyName("name")]
    public required string Name { get; set; }

    [JsonPropertyName("value")]
    public string? Value { get; set; }
}

public class ArgoWorkflowStatus
{
    [JsonPropertyName("phase")]
    public string? Phase { get; set; }

    [JsonPropertyName("message")]
    public string? Message { get; set; }

    [JsonPropertyName("startedAt")]
    public DateTime? StartedAt { get; set; }

    [JsonPropertyName("finishedAt")]
    public DateTime? FinishedAt { get; set; }

    [JsonPropertyName("outputs")]
    public ArgoOutputs? Outputs { get; set; }

    [JsonPropertyName("nodes")]
    public Dictionary<string, ArgoNodeStatus> Nodes { get; set; } = [];
}

public class ArgoNodeStatus
{
    [JsonPropertyName("displayName")]
    public string? DisplayName { get; set; }

    [JsonPropertyName("type")]
    public string? Type { get; set; }

    [JsonPropertyName("phase")]
    public string? Phase { get; set; }

    [JsonPropertyName("message")]
    public string? Message { get; set; }

    [JsonPropertyName("startedAt")]
    public DateTime? StartedAt { get; set; }

    [JsonPropertyName("finishedAt")]
    public DateTime? FinishedAt { get; set; }

    [JsonPropertyName("outputs")]
    public ArgoOutputs? Outputs { get; set; }

    [JsonPropertyName("children")]
    public List<string>? Children { get; set; }

    [JsonPropertyName("nodeFlag")]
    public ArgoNodeFlag? NodeFlag { get; set; }
}

public class ArgoNodeFlag
{
    [JsonPropertyName("retried")]
    public bool Retried { get; set; }
}

public class ArgoOutputs
{
    [JsonPropertyName("parameters")]
    public List<ArgoParameter> Parameters { get; set; } = [];
}
