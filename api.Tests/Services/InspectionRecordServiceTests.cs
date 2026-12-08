using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using api.Database.Context;
using api.Database.Models;
using api.MQTT;
using api.Services;
using Api.Test.Database;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;
using Xunit;

namespace Api.Test.Services;

public class InspectionRecordServiceTests : IAsyncLifetime
{
    private PostgreSqlContainer _container = null!;
    private TestWebApplicationFactory<Program> _factory = null!;
    private SaraDbContext _context = null!;
    private DatabaseUtilities _db = null!;

    public async ValueTask InitializeAsync()
    {
        (_container, string cs) = await TestSetupHelpers.ConfigurePostgreSqlDatabase();
        _factory = TestSetupHelpers.ConfigureWebApplicationFactory(cs);
        _ = _factory.Services;
        _context = TestSetupHelpers.ConfigurePostgreSqlContext(cs);
        _db = new DatabaseUtilities(_context);
    }

    public async ValueTask DisposeAsync()
    {
        await _context.DisposeAsync();
        await _factory.DisposeAsync();
        await _container.DisposeAsync();
        GC.SuppressFinalize(this);
    }

    private async Task<InspectionRecord> CreateInScope(IsarInspectionResultMessage message)
    {
        using var scope = _factory.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IInspectionRecordService>();
        return (await service.CreateFromMqttMessage(message)).Record;
    }

    [Fact]
    public async Task CreateFromMqttMessage_ImageWithoutRequiredAnalysis_UsesConfiguredDefault()
    {
        var message = _db.NewIsarInspectionResultMessage(inspectionType: "image");

        var created = await CreateInScope(message);

        var analysis = Assert.Single(created.Analyses);
        Assert.Equal("Anonymize", analysis.AnalysisType);
    }

    [Fact]
    public async Task CreateFromMqttMessage_ExplicitRequiredAnalysis_OverridesConfiguredDefault()
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "image",
            requiredAnalysis: ["per-record-test"]
        );

        var created = await CreateInScope(message);

        var analysis = Assert.Single(created.Analyses);
        Assert.Equal("per-record-test", analysis.AnalysisType);
    }

    [Theory]
    [InlineData("Video", "clip.mp4", "Passthrough")]
    [InlineData("ThermalVideo", "clip.mp4", "Passthrough")]
    [InlineData("AcousticMeasurement", "clip.mp4", "AnonymizeAcoustic")]
    [InlineData("acousticmeasurement", "clip.mp4", "AnonymizeAcoustic")]
    [InlineData("AcousticMeasurement", "clip.MP4", "AnonymizeAcoustic")]
    [InlineData("ThermalImage", "thermal.fff", "ThermalConversion")]
    public async Task CreateFromMqttMessage_TypeAndExtensionMatch_UsesConfiguredDefault(
        string inspectionType,
        string blobName,
        string expectedAnalysis
    )
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: inspectionType,
            blobName: blobName
        );

        var created = await CreateInScope(message);

        var analysis = Assert.Single(created.Analyses);
        Assert.Equal(expectedAnalysis, analysis.AnalysisType);
    }

    [Fact]
    public async Task CreateFromMqttMessage_TypeAndExtensionMismatch_FallsBackToTypeOnlyDefault()
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "AcousticMeasurement",
            blobName: "still.jpg"
        );

        var created = await CreateInScope(message);

        Assert.Empty(created.Analyses);
    }

    [Fact]
    public async Task CreateFromMqttMessage_ImageWithJpg_StillUsesTypeOnlyDefault()
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "Image",
            blobName: "photo.jpg"
        );

        var created = await CreateInScope(message);

        var analysis = Assert.Single(created.Analyses);
        Assert.Equal("Anonymize", analysis.AnalysisType);
    }

    [Fact]
    public async Task CreateFromMqttMessage_ThermalImageWithOtherExtension_FallsBackToAnonymize()
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "ThermalImage",
            blobName: "thermal.jpg"
        );

        var created = await CreateInScope(message);

        var analysis = Assert.Single(created.Analyses);
        Assert.Equal("Anonymize", analysis.AnalysisType);
    }

    [Fact]
    public async Task CreateFromMqttMessage_ExplicitRequiredAnalysis_OverridesTypeAndExtensionDefault()
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "AcousticMeasurement",
            blobName: "clip.mp4",
            requiredAnalysis: ["per-record-test"]
        );

        var created = await CreateInScope(message);

        var analysis = Assert.Single(created.Analyses);
        Assert.Equal("per-record-test", analysis.AnalysisType);
    }

    [Fact]
    public async Task CreateFromMqttMessage_UnmappedTypeWithoutRequiredAnalysis_HasNoAnalysis()
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "Audio",
            blobName: "recording.wav"
        );

        var created = await CreateInScope(message);

        Assert.Empty(created.Analyses);
    }

    [Theory]
    [InlineData("RI_ANOMALY", true)]
    [InlineData("ri_normal", false)]
    [InlineData("RI_UNEXPECTED", null)]
    public async Task CreateFromMqttMessage_WithAcousticMetadata_StoresIsarDetectionResult(
        string result,
        bool? expectedDetection
    )
    {
        var message = _db.NewIsarInspectionResultMessage(
            inspectionType: "AcousticMeasurement",
            blobName: "clip.mp4",
            acousticMetadata: DatabaseUtilities.NewAcousticMetadataMessage(result),
            timestamp: new DateTime(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc)
        );

        var created = await CreateInScope(message);

        var stored = Assert.Single(
            await _context
                .InspectionResults.Where(r => r.InspectionRecordId == created.Id)
                .ToListAsync(TestContext.Current.CancellationToken)
        );
        Assert.Equal(ResultSource.Isar, stored.Source);
        Assert.Equal(AnalysisTypeEnum.AcousticMeasurement, stored.AnalysisType);
        Assert.Equal(expectedDetection, stored.Detection);
        Assert.Equal(message.Timestamp, stored.CreatedAt);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CreateAndTrigger_SavesGroupWithRecordAtomically(bool invalidBlob)
    {
        using var scope = _factory.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IInspectionRecordService>();
        var request = new CreateInspectionRecordRequest
        {
            InspectionId = "manual-inspection",
            InstallationCode = "test",
            BlobStorageLocation = new BlobStorageLocation
            {
                StorageAccount = invalidBlob ? null! : "account",
                BlobContainer = "container",
                BlobName = "image.jpg",
            },
            AnalysisGroup = new CreateInspectionRecordAnalysisGroup
            {
                AnalysisGroupId = "manual-group",
                AnalysisGroupSize = 2,
                AnalysisGroupAnalyses = [],
            },
        };

        if (invalidBlob)
        {
            await Assert.ThrowsAsync<DbUpdateException>(() => service.CreateAndTrigger(request));
        }
        else
        {
            var record = await service.CreateAndTrigger(request);
            var group = await _context.AnalysisGroups.SingleAsync(
                TestContext.Current.CancellationToken
            );
            Assert.Equal(group.Id, record.AnalysisGroupId);
        }

        Assert.Equal(
            invalidBlob ? 0 : 1,
            await _context.InspectionRecords.CountAsync(TestContext.Current.CancellationToken)
        );
        Assert.Equal(
            invalidBlob ? 0 : 1,
            await _context.AnalysisGroups.CountAsync(TestContext.Current.CancellationToken)
        );
    }

    [Fact]
    public async Task CreateFromMqttMessage_MessageWithoutPose_PersistsNullPoseFields()
    {
        var message = _db.NewIsarInspectionResultMessage();

        var created = await CreateInScope(message);

        await _context.Entry(created).ReloadAsync(TestContext.Current.CancellationToken);

        Assert.Null(created.RobotPose);
        Assert.Null(created.TargetPosition);
    }

    [Fact]
    public async Task CreateFromMqttMessage_MessageWithFullPose_PersistsPoseValues()
    {
        var robotPose = new Pose(
            new Position(1.0f, 2.0f, 3.0f),
            new Orientation(0.1f, 0.2f, 0.3f, 0.4f)
        );
        var targetPosition = new Position(7.0f, 8.0f, 9.0f);
        var message = _db.NewIsarInspectionResultMessage(
            robotPose: robotPose,
            targetPosition: targetPosition
        );

        var created = await CreateInScope(message);

        await _context.Entry(created).ReloadAsync(TestContext.Current.CancellationToken);

        Assert.Equal(1.0f, created.RobotPose!.Position.X);
        Assert.Equal(0.4f, created.RobotPose.Orientation.W);
        Assert.Equal(8.0f, created.TargetPosition!.Y);
    }

    [Fact]
    public async Task CreateFromMqttMessage_PersistsMissionName()
    {
        var message = _db.NewIsarInspectionResultMessage(
            missionName: "Perimeterrunde - Nordsiden - utenom fase 2",
            inspectionDescription: "Perimeter 2"
        );

        var created = await CreateInScope(message);

        var persisted = await _context.InspectionRecords.SingleAsync(
            r => r.Id == created.Id,
            TestContext.Current.CancellationToken
        );

        Assert.Equal(message.MissionName, persisted.MissionName);
    }

    private async Task<InspectionRecord> AddAnalysisInScope(
        Guid recordId,
        AnalysisTypeEnum analysisName
    )
    {
        using var scope = _factory.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IInspectionRecordService>();
        return await service.AddAnalysis(recordId, analysisName);
    }

    private Task<InspectionRecord> ReloadRecordAsync(Guid recordId) =>
        _context
            .InspectionRecords.AsNoTracking()
            .Include(r => r.Analyses)
                .ThenInclude(a => a.Runs)
            .SingleAsync(r => r.Id == recordId, TestContext.Current.CancellationToken);

    [Fact]
    public async Task AddAnalysis_TypeNotOnRecord_AttachesAnalysisAndTriggersOnlyIt()
    {
        var created = await CreateInScope(
            _db.NewIsarInspectionResultMessage(requiredAnalysis: ["per-record-test"])
        );

        await AddAnalysisInScope(created.Id, AnalysisTypeEnum.ThermalReading);

        var record = await ReloadRecordAsync(created.Id);
        Assert.Equal(2, record.Analyses.Count);

        var added = Assert.Single(record.Analyses, a => a.AnalysisType == "ThermalReading");
        Assert.Single(added.Runs);

        var existing = Assert.Single(record.Analyses, a => a.AnalysisType == "per-record-test");
        Assert.Empty(existing.Runs);

        var request = Assert.Single(_factory.ArgoWorkflowClient.Requests);
        Assert.StartsWith("thermalreading-", request.Resource.Metadata.Name);
    }

    [Fact]
    public async Task AddAnalysis_TypeAlreadyOnRecord_RerunsOnlyThatAnalysis()
    {
        var created = await CreateInScope(
            _db.NewIsarInspectionResultMessage(
                requiredAnalysis: ["ThermalReading", "per-record-test"]
            )
        );

        await AddAnalysisInScope(created.Id, AnalysisTypeEnum.ThermalReading);
        await AddAnalysisInScope(created.Id, AnalysisTypeEnum.ThermalReading);

        var record = await ReloadRecordAsync(created.Id);
        Assert.Equal(2, record.Analyses.Count);

        var rerun = Assert.Single(record.Analyses, a => a.AnalysisType == "ThermalReading");
        Assert.Equal(2, rerun.Runs.Count);
        Assert.Equal([1, 2], rerun.Runs.Select(r => r.RunNumber).Order());

        var untouched = Assert.Single(record.Analyses, a => a.AnalysisType == "per-record-test");
        Assert.Empty(untouched.Runs);

        Assert.Equal(2, _factory.ArgoWorkflowClient.Requests.Count);
    }

    [Fact]
    public async Task AddAnalysis_UnconfiguredType_ThrowsAndDoesNotModifyRecord()
    {
        var created = await CreateInScope(
            _db.NewIsarInspectionResultMessage(requiredAnalysis: ["per-record-test"])
        );

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            AddAnalysisInScope(created.Id, AnalysisTypeEnum.CO2)
        );

        var record = await ReloadRecordAsync(created.Id);
        var analysis = Assert.Single(record.Analyses);
        Assert.Equal("per-record-test", analysis.AnalysisType);
        Assert.Empty(_factory.ArgoWorkflowClient.Requests);
    }

    [Fact]
    public async Task AddAnalysis_UnknownRecord_ThrowsKeyNotFound()
    {
        await Assert.ThrowsAsync<KeyNotFoundException>(() =>
            AddAnalysisInScope(Guid.NewGuid(), AnalysisTypeEnum.ThermalReading)
        );
        Assert.Empty(_factory.ArgoWorkflowClient.Requests);
    }
}
