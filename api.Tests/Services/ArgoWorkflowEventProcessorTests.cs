using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using api.Database.Context;
using api.Database.Models;
using api.Services;
using Api.Test.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;
using Xunit;

namespace Api.Test.Services;

public class ArgoWorkflowEventProcessorTests : IAsyncLifetime
{
    private PostgreSqlContainer _container = null!;
    private TestWebApplicationFactory<Program> _factory = null!;
    private SaraDbContext _context = null!;
    private DatabaseUtilities _db = null!;

    public async ValueTask InitializeAsync()
    {
        (_container, string connectionString) =
            await TestSetupHelpers.ConfigurePostgreSqlDatabase();
        _factory = TestSetupHelpers.ConfigureWebApplicationFactory(connectionString);
        _ = _factory.Services;
        _context = TestSetupHelpers.ConfigurePostgreSqlContext(connectionString);
        _db = new DatabaseUtilities(_context);
    }

    public async ValueTask DisposeAsync()
    {
        await _context.DisposeAsync();
        await _factory.DisposeAsync();
        await _container.DisposeAsync();
    }

    [Fact]
    public async Task NodeEvents_ReconcileEveryStepAndCompleteRun()
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var first = await _db.NewWorkflow(run, workflowType: "test-workflow-1", stepNumber: 1);
        var second = await _db.NewWorkflow(run, workflowType: "test-workflow-2", stepNumber: 2);
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        await Process(
            run,
            "Succeeded",
            Node(first, "Succeeded", "{\"step\":1}"),
            Node(second, "Succeeded", "{\"step\":2}")
        );

        await _context.Entry(first).ReloadAsync(TestContext.Current.CancellationToken);
        await _context.Entry(second).ReloadAsync(TestContext.Current.CancellationToken);
        await _context.Entry(run).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(WorkflowStatus.Succeeded, first.Status);
        Assert.Equal(WorkflowStatus.Succeeded, second.Status);
        Assert.Equal("node-0", first.ArgoNodeId);
        Assert.Equal("node-1", second.ArgoNodeId);
        Assert.Equal(AnalysisRunStatus.Succeeded, run.Status);
        var acknowledged = Assert.Single(_factory.ArgoWorkflowClient.ReconciledWorkflows);
        Assert.Equal(first.ArgoWorkflowName, acknowledged.Name);
        Assert.Equal("argo-uid", acknowledged.Uid);
        Assert.Equal("10", acknowledged.ResourceVersion);
    }

    [Fact]
    public async Task GateOmittedNodes_MarkRunSkipped()
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var gate = await _db.NewWorkflow(run, workflowType: "test-gate", stepNumber: 1);
        var downstream = await _db.NewWorkflow(run, workflowType: "test-workflow-2", stepNumber: 2);
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        await Process(
            run,
            "Succeeded",
            Node(gate, "Succeeded", "{\"skip\":true}"),
            Node(downstream, "Omitted")
        );

        await _context.Entry(downstream).ReloadAsync(TestContext.Current.CancellationToken);
        await _context.Entry(run).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(WorkflowStatus.Skipped, downstream.Status);
        Assert.Equal(AnalysisRunStatus.Skipped, run.Status);
        Assert.Contains("test-gate gate matched", run.SkipReason);
        Assert.Single(_factory.ArgoWorkflowClient.ReconciledWorkflows);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DuplicateTerminalEvent_RetriesAcknowledgmentWithoutRedispatch(bool patchFails)
    {
        var record = await _db.NewInspectionRecord(inspectionId: "inspection-cloe");
        var analysis = await _db.NewAnalysis(inspectionRecords: [record]);
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var workflow = await _db.NewWorkflow(run, workflowType: "cloe");
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);
        var node = Node(workflow, "Succeeded", "{\"oilLevel\":0.42,\"confidence\":0.9}");

        if (patchFails)
        {
            _factory.ArgoWorkflowClient.ReconcileException = new InvalidOperationException(
                "Patch failed"
            );
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                Process(run, "Succeeded", node)
            );
            Assert.Empty(_factory.ArgoWorkflowClient.ReconciledWorkflows);
            await _context.Entry(run).ReloadAsync(TestContext.Current.CancellationToken);
            Assert.Equal(AnalysisRunStatus.Succeeded, run.Status);
            _factory.ArgoWorkflowClient.ReconcileException = null;
        }
        else
        {
            await Process(run, "Succeeded", node);
        }
        await Process(run, "Succeeded", node);

        Assert.Single(_factory.MqttPublisher.AnalysisResultMessages);
        Assert.Equal(patchFails ? 1 : 2, _factory.ArgoWorkflowClient.ReconciledWorkflows.Count);
    }

    private const string ReadyResult = """
        {"oilLevel":0.42,"confidence":1.0,"temperature":21,"isBreak":true,
         "outputBlobStorageLocation":{"storageAccount":"outstorage","blobContainer":"output","blobName":"visualized.jpg"}}
        """;

    [Theory]
    [InlineData("cloe", false)]
    [InlineData("thermal-reading", false)]
    [InlineData("fencilla", false)]
    [InlineData("anonymizer", true)]
    [InlineData("copy-raw-to-visualized", true)]
    public async Task ReadinessNotification_SeesCommittedResult(
        string workflowType,
        bool visualization
    )
    {
        var record = await _db.NewInspectionRecord();
        var analysis = await _db.NewAnalysis(inspectionRecords: [record]);
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var workflow = await _db.NewWorkflow(run, workflowType: workflowType);
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        Workflow? snapshot = null;
        _factory.MqttPublisher.BeforePublish = async id =>
        {
            snapshot = await _context
                .Workflows.AsNoTracking()
                .SingleAsync(w => w.Id == id, TestContext.Current.CancellationToken);
        };

        await Process(run, "Running", Node(workflow, "Succeeded", ReadyResult));

        Assert.NotNull(snapshot);
        Assert.Equal(WorkflowStatus.Succeeded, snapshot.Status);
        Assert.Equal(ReadyResult, snapshot.ResultJson);
        Assert.NotNull(snapshot.CompletedAt);
        Assert.Equal("visualized.jpg", snapshot.OutputBlobStorageLocation?.BlobName);
        Assert.Equal(visualization ? 1 : 0, _factory.MqttPublisher.VisualizationMessages.Count);
        Assert.Equal(visualization ? 0 : 1, _factory.MqttPublisher.AnalysisResultMessages.Count);
        await _context.Entry(run).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(AnalysisRunStatus.InProgress, run.Status);

        var results = await _context
            .InspectionResults.AsNoTracking()
            .ToListAsync(TestContext.Current.CancellationToken);
        if (visualization)
        {
            Assert.Empty(results);
            return;
        }
        var result = Assert.Single(results);
        Assert.Equal(record.Id, result.InspectionRecordId);
        Assert.Equal(workflow.Id, result.WorkflowId);
        Assert.Equal(ResultSource.Argo, result.Source);
        Assert.Equal(snapshot.CompletedAt, result.CreatedAt);
    }

    [Fact]
    public async Task StaleUid_IsIgnored()
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var workflow = await _db.NewWorkflow(run, workflowType: "test-workflow-1");
        SetArgoIdentity(run, "current-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        await Process(run, "Succeeded", Node(workflow, "Succeeded", "{}"), "stale-uid");

        await _context.Entry(workflow).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(WorkflowStatus.Pending, workflow.Status);
        Assert.Empty(_factory.ArgoWorkflowClient.ReconciledWorkflows);
    }

    [Theory]
    [InlineData("Failed")]
    [InlineData("Error")]
    public async Task FailedWorkflow_IsAcknowledgedAfterEveryStepIsReconciled(string phase)
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var first = await _db.NewWorkflow(run, workflowType: "test-workflow-1", stepNumber: 1);
        var second = await _db.NewWorkflow(run, workflowType: "test-workflow-2", stepNumber: 2);
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        await Process(run, phase, Node(first, phase));

        await _context.Entry(run).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(AnalysisRunStatus.Failed, run.Status);
        Assert.Empty(_factory.ArgoWorkflowClient.ReconciledWorkflows);

        await Process(run, phase, Node(first, phase), Node(second, "Omitted"));

        await _context.Entry(second).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(WorkflowStatus.Skipped, second.Status);
        Assert.Single(_factory.ArgoWorkflowClient.ReconciledWorkflows);
    }

    [Theory]
    [InlineData("Running", "Succeeded")]
    [InlineData("Succeeded", "Running")]
    public async Task IncompleteReconciliation_IsNotAcknowledged(string phase, string nodePhase)
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var workflow = await _db.NewWorkflow(run, workflowType: "test-workflow-1");
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        await Process(run, phase, Node(workflow, nodePhase, "{}"));

        await _context.Entry(run).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(AnalysisRunStatus.InProgress, run.Status);
        Assert.Empty(_factory.ArgoWorkflowClient.ReconciledWorkflows);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task AcknowledgedOrDeletedWorkflow_IsNotPatched(bool reconciled, bool deleted)
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var workflow = await _db.NewWorkflow(run, workflowType: "test-workflow-1");
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        await Process(
            run,
            "Succeeded",
            [Node(workflow, "Succeeded", "{}")],
            "argo-uid",
            reconciled,
            deleted
        );

        await _context.Entry(workflow).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(
            reconciled ? WorkflowStatus.Pending : WorkflowStatus.Succeeded,
            workflow.Status
        );
        Assert.Empty(_factory.ArgoWorkflowClient.ReconciledWorkflows);
    }

    [Fact]
    public async Task RetryExhausted_StoresFinalAttemptFailure()
    {
        var (run, workflow) = await NewInProgressWorkflow();
        var task = AnalysisWorkflowGraphBuilder.GetTaskName(workflow);
        var nodes = JsonSerializer.Deserialize<ArgoNodeStatus[]>(
            $$"""
            [
              {
                "displayName": "{{task}}", "type": "Retry", "phase": "Error",
                "message": "No more retries left",
                "children": ["node-1", "node-2", "node-3"]
              },
              {
                "displayName": "{{task}}(0)", "type": "Pod", "phase": "Failed",
                "message": "main: OOMKilled (exit code 137)",
                "nodeFlag": { "retried": true }
              },
              {
                "displayName": "{{task}}(1)", "type": "Pod", "phase": "Error",
                "message": "main: Error (exit code 1): Traceback\nValueError: bad input",
                "nodeFlag": { "retried": true }
              },
              {
                "displayName": "{{task}}.onExit", "type": "Pod", "phase": "Failed",
                "message": "hook failed"
              }
            ]
            """
        )!;

        await Process(run, "Failed", nodes);

        await _context.Entry(workflow).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(WorkflowStatus.Failed, workflow.Status);
        Assert.Equal(
            "main: Error (exit code 1): Traceback\nValueError: bad input",
            workflow.ErrorMessage
        );
        Assert.Equal("node-0", workflow.ArgoNodeId);
    }

    [Fact]
    public async Task SpotFallbackExhausted_StoresFinalRegularAttemptFailure()
    {
        var (run, workflow) = await NewInProgressWorkflow();
        var task = AnalysisWorkflowGraphBuilder.GetTaskName(workflow);
        var nodes = JsonSerializer.Deserialize<ArgoNodeStatus[]>(
            $$"""
            [
              {
                "displayName": "{{task}}", "type": "Steps", "phase": "Failed",
                "message": "child 'node-3' failed",
                "children": ["node-1"]
              },
              {
                "displayName": "[0]", "type": "StepGroup", "phase": "Succeeded",
                "children": ["node-2"]
              },
              {
                "displayName": "spot", "type": "Pod", "phase": "Failed",
                "message": "pod deleted",
                "children": ["node-3"]
              },
              {
                "displayName": "[1]", "type": "StepGroup", "phase": "Failed",
                "message": "child 'node-4' failed",
                "children": ["node-4"]
              },
              {
                "displayName": "regular", "type": "Retry", "phase": "Failed",
                "message": "No more retries left",
                "children": ["node-5", "node-6"]
              },
              {
                "displayName": "regular(0)", "type": "Pod", "phase": "Failed",
                "message": "main: OOMKilled (exit code 137)",
                "nodeFlag": { "retried": true }
              },
              {
                "displayName": "regular(1)", "type": "Pod", "phase": "Failed",
                "message": "main: Error (exit code 1): Traceback\nValueError: bad input",
                "nodeFlag": { "retried": true }
              }
            ]
            """
        )!;

        await Process(run, "Failed", nodes);

        await _context.Entry(workflow).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal(
            "main: Error (exit code 1): Traceback\nValueError: bad input",
            workflow.ErrorMessage
        );
    }

    [Theory]
    [InlineData("missing")]
    [InlineData("blank")]
    [InlineData("nul")]
    [InlineData("null-node")]
    [InlineData("null-children")]
    public async Task RetryWithoutUsableFinalAttempt_KeepsWrapperMessage(string finalAttempt)
    {
        var (run, workflow) = await NewInProgressWorkflow();
        var wrapper = Node(workflow, "Failed");
        wrapper.Type = "Retry";
        wrapper.Message = "No more retries left";
        wrapper.Children = finalAttempt == "null-children" ? null : ["node-1", "node-2"];
        var nodes = new List<ArgoNodeStatus>
        {
            wrapper,
            new()
            {
                Type = "Pod",
                Phase = "Failed",
                Message = "main: OOMKilled (exit code 137)",
                NodeFlag = new ArgoNodeFlag { Retried = true },
            },
        };
        if (finalAttempt == "null-node")
        {
            nodes.Add(null!);
        }
        else if (finalAttempt != "missing")
        {
            nodes.Add(
                new()
                {
                    Type = "Pod",
                    Phase = "Failed",
                    Message = finalAttempt == "nul" ? "main: Error (exit code 1): \0" : null,
                    NodeFlag = new ArgoNodeFlag { Retried = true },
                }
            );
        }

        await Process(run, "Failed", nodes.ToArray());

        await _context.Entry(workflow).ReloadAsync(TestContext.Current.CancellationToken);
        Assert.Equal("No more retries left", workflow.ErrorMessage);
    }

    private async Task<(AnalysisRun Run, Workflow Workflow)> NewInProgressWorkflow()
    {
        var analysis = await _db.NewAnalysis();
        var run = await _db.NewAnalysisRun(analysis);
        run.Status = AnalysisRunStatus.InProgress;
        var workflow = await _db.NewWorkflow(run, workflowType: "test-workflow-1");
        SetArgoIdentity(run, "argo-uid");
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);
        return (run, workflow);
    }

    private void SetArgoIdentity(AnalysisRun run, string uid)
    {
        foreach (var workflow in run.Workflows)
        {
            workflow.ArgoWorkflowName = AnalysisWorkflowGraphBuilder.GetArgoWorkflowName(
                run.Analysis.AnalysisType,
                run.Id
            );
            workflow.ArgoWorkflowUid = uid;
        }
    }

    private static ArgoNodeStatus Node(Workflow workflow, string phase, string? result = null) =>
        new()
        {
            DisplayName = AnalysisWorkflowGraphBuilder.GetTaskName(workflow),
            Type = "DAG",
            Phase = phase,
            Outputs = result is null
                ? null
                : new ArgoOutputs
                {
                    Parameters = [new ArgoParameter { Name = "result", Value = result }],
                },
        };

    private async Task Process(AnalysisRun run, string phase, params ArgoNodeStatus[] nodes) =>
        await Process(run, phase, nodes, "argo-uid");

    private async Task Process(AnalysisRun run, string phase, ArgoNodeStatus node, string uid) =>
        await Process(run, phase, [node], uid);

    private async Task Process(
        AnalysisRun run,
        string phase,
        ArgoNodeStatus[] nodes,
        string uid,
        bool reconciled = false,
        bool deleted = false
    )
    {
        using var scope = _factory.Services.CreateScope();
        var processor = scope.ServiceProvider.GetRequiredService<IArgoWorkflowEventProcessor>();
        await processor.HandleWorkflowEventAsync(
            new ArgoWorkflowResource
            {
                IsDeleted = deleted,
                Metadata = new ArgoObjectMetadata
                {
                    Name = AnalysisWorkflowGraphBuilder.GetArgoWorkflowName(
                        run.Analysis.AnalysisType,
                        run.Id
                    ),
                    Uid = uid,
                    ResourceVersion = "10",
                    Labels = new Dictionary<string, string>
                    {
                        [ArgoWorkflowClient.AnalysisRunIdLabel] = run.Id.ToString(),
                        [ArgoWorkflowClient.ReconciledLabel] = reconciled ? "true" : "false",
                    },
                },
                Status = new ArgoWorkflowStatus
                {
                    Phase = phase,
                    Nodes = nodes
                        .Select((node, index) => (node, index))
                        .ToDictionary(pair => $"node-{pair.index}", pair => pair.node),
                },
            },
            TestContext.Current.CancellationToken
        );
    }
}
