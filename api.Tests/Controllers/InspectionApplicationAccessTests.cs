using System;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using System.Threading.Tasks;
using api.Database.Context;
using api.Database.Models;
using Api.Test.Database;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Testcontainers.PostgreSql;
using Xunit;

namespace Api.Test.Controllers;

public class InspectionApplicationAccessTests : IAsyncLifetime
{
    private const string Issuer = "https://sara.test";
    private const string Audience = "00000000-0000-0000-0000-000000000000";
    private readonly SymmetricSecurityKey _key = new(RandomNumberGenerator.GetBytes(32));
    private PostgreSqlContainer _container = null!;
    private TestWebApplicationFactory<Program> _factory = null!;
    private WebApplicationFactory<Program> _application = null!;
    private SaraDbContext _context = null!;
    private DatabaseUtilities _db = null!;
    private HttpClient _client = null!;

    public async ValueTask InitializeAsync()
    {
        (_container, string connectionString) =
            await TestSetupHelpers.ConfigurePostgreSqlDatabase();
        _factory = TestSetupHelpers.ConfigureUnauthenticatedWebApplicationFactory(connectionString);
        _application = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services =>
                services.PostConfigure<JwtBearerOptions>(
                    JwtBearerDefaults.AuthenticationScheme,
                    options =>
                    {
                        // Keep the real bearer handler and claim mapping, but trust a local test issuer.
                        var configuration = new OpenIdConnectConfiguration { Issuer = Issuer };
                        configuration.SigningKeys.Add(_key);
                        options.ConfigurationManager =
                            new StaticConfigurationManager<OpenIdConnectConfiguration>(
                                configuration
                            );
                        options.TokenValidationParameters.IssuerValidator = null;
                        options.TokenValidationParameters.ValidIssuer = Issuer;
                        options.TokenValidationParameters.ValidAudience = Audience;
                    }
                )
            )
        );
        _client = _application.CreateClient();
        _context = TestSetupHelpers.ConfigurePostgreSqlContext(connectionString);
        _db = new DatabaseUtilities(_context);
    }

    public async ValueTask DisposeAsync()
    {
        _client.Dispose();
        await _context.DisposeAsync();
        await _application.DisposeAsync();
        await _factory.DisposeAsync();
        await _container.DisposeAsync();
    }

    private void UseApplicationRoles(params string[] roles)
    {
        var claims = roles
            .Select(role => new Claim("roles", role))
            .Append(new Claim("idtyp", "app"));
        var token = new JwtSecurityToken(
            Issuer,
            Audience,
            claims,
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddMinutes(5),
            signingCredentials: new SigningCredentials(_key, SecurityAlgorithms.HmacSha256)
        );
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            new JwtSecurityTokenHandler().WriteToken(token)
        );
    }

    [Fact]
    public async Task AppOnlyReadsFilterInstallationsAndNestedAnalysesBeforePagination()
    {
        var allowed = await _db.NewInspectionRecord(installationCode: "tst");
        var denied = await _db.NewInspectionRecord(installationCode: "NON", inspectionId: "denied");
        var safeAnalysis = await _db.NewAnalysis(type: "CLOE", inspectionRecords: [allowed]);
        var mixedAnalysis = await _db.NewAnalysis(
            type: "CLOE",
            inspectionRecords: [allowed, denied]
        );
        await _db.NewAnalysis(type: "CLOE", inspectionRecords: [denied]);
        UseApplicationRoles("Role.Observer.tst");

        using var page = JsonDocument.Parse(
            await _client.GetStringAsync(
                "/api/inspection-record?AnalysisTypes=CLOE&PageSize=1",
                TestContext.Current.CancellationToken
            )
        );
        Assert.Equal(1, page.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(1, page.RootElement.GetProperty("totalPages").GetInt32());
        Assert.Equal(
            allowed.Id,
            page.RootElement.GetProperty("items")[0].GetProperty("id").GetGuid()
        );
        Assert.Contains(safeAnalysis.Id.ToString(), page.RootElement.GetRawText());
        Assert.DoesNotContain(mixedAnalysis.Id.ToString(), page.RootElement.GetRawText());
        Assert.DoesNotContain(denied.Id.ToString(), page.RootElement.GetRawText());

        foreach (
            var path in new[]
            {
                $"/api/inspection-record/id/{allowed.Id}",
                $"/api/inspection-record/inspection-id/{allowed.InspectionId}",
            }
        )
        {
            var json = await _client.GetStringAsync(path, TestContext.Current.CancellationToken);
            Assert.Contains(safeAnalysis.Id.ToString(), json);
            Assert.DoesNotContain(mixedAnalysis.Id.ToString(), json);
            Assert.DoesNotContain(denied.Id.ToString(), json);
        }

        foreach (
            var path in new[]
            {
                $"/api/inspection-record/id/{denied.Id}",
                $"/api/inspection-record/inspection-id/{denied.InspectionId}",
                $"/api/inspection-record/id/{Guid.NewGuid()}",
            }
        )
        {
            using var response = await _client.GetAsync(
                path,
                TestContext.Current.CancellationToken
            );
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        using var filteredPage = JsonDocument.Parse(
            await _client.GetStringAsync(
                "/api/inspection-record?InstallationCode=NON",
                TestContext.Current.CancellationToken
            )
        );
        Assert.Equal(0, filteredPage.RootElement.GetProperty("totalCount").GetInt32());

        UseApplicationRoles("Role.Observer.TST", "Role.Observer.NON");
        var combined = await _client.GetStringAsync(
            $"/api/inspection-record/id/{allowed.Id}",
            TestContext.Current.CancellationToken
        );
        Assert.Contains(mixedAnalysis.Id.ToString(), combined);
    }

    [Fact]
    public async Task ObserverApplicationCanSubmitFeedbackButCannotPerformAdminMutations()
    {
        var record = await _db.NewInspectionRecord();
        var analysis = await _db.NewAnalysis(type: "CLOE", inspectionRecords: [record]);
        var run = await _db.NewAnalysisRun(analysis);
        UseApplicationRoles("Role.Observer.TST");

        using var feedback = await _client.PutAsJsonAsync(
            $"/api/feedback/analysis-run/{run.Id}",
            new { isCorrect = true },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, feedback.StatusCode);
        using var updated = await _client.PutAsJsonAsync(
            $"/api/feedback/analysis-run/{run.Id}",
            new { isCorrect = false },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.False(
            (
                await _context.AnalysisRunFeedbacks.SingleAsync(
                    f => f.AnalysisRunId == run.Id,
                    TestContext.Current.CancellationToken
                )
            ).IsCorrect
        );
        using var deleteFeedback = await _client.DeleteAsync(
            $"/api/feedback/analysis-run/{run.Id}",
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, deleteFeedback.StatusCode);
        using var delete = await _client.DeleteAsync(
            $"/api/inspection-record/id/{record.Id}",
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, delete.StatusCode);
        using var create = await _client.PostAsJsonAsync(
            "/api/inspection-record",
            new { },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, create.StatusCode);
        using var addAnalysis = await _client.PostAsJsonAsync(
            $"/api/inspection-record/id/{record.Id}/analyses",
            new { analysisName = "CLOE" },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, addAnalysis.StatusCode);
    }

    [Fact]
    public async Task AppOnlyFeedbackRequiresEveryLinkedInstallation()
    {
        var allowed = await _db.NewInspectionRecord();
        var denied = await _db.NewInspectionRecord(installationCode: "NON", inspectionId: "denied");
        var deniedAnalysis = await _db.NewAnalysis(type: "CLOE", inspectionRecords: [denied]);
        var mixedAnalysis = await _db.NewAnalysis(
            type: "CLOE",
            inspectionRecords: [allowed, denied]
        );
        var deniedRun = await _db.NewAnalysisRun(deniedAnalysis);
        var mixedRun = await _db.NewAnalysisRun(mixedAnalysis);
        UseApplicationRoles("Role.Observer.TST");

        foreach (var run in new[] { deniedRun, mixedRun })
        {
            using var response = await _client.PutAsJsonAsync(
                $"/api/feedback/analysis-run/{run.Id}",
                new { isCorrect = true },
                TestContext.Current.CancellationToken
            );
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }
        Assert.False(
            await _context.AnalysisRunFeedbacks.AnyAsync(TestContext.Current.CancellationToken)
        );

        UseApplicationRoles("Role.Observer.TST", "Role.Observer.NON");
        using var permitted = await _client.PutAsJsonAsync(
            $"/api/feedback/analysis-run/{mixedRun.Id}",
            new { isCorrect = true },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, permitted.StatusCode);
    }

    [Fact]
    public async Task InspectionReadsAcceptExistingRolesAndRejectMalformedObserverRoles()
    {
        var record = await _db.NewInspectionRecord();
        foreach (var role in new[] { "Role.Observer.TST", "Role.Admin" })
        {
            UseApplicationRoles(role);
            using var response = await _client.GetAsync(
                $"/api/inspection-record/id/{record.Id}",
                TestContext.Current.CancellationToken
            );
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        foreach (
            var role in new[]
            {
                "Role.Observer",
                "Role.Observer.TSTX",
                "Role.Observer.TS",
                "Role.Observer.T-T",
                "Role.Observer.\u00c5AA",
                "Role.Observer.TST.extra",
                "Role.observer.TST",
            }
        )
        {
            UseApplicationRoles(role);
            using var response = await _client.GetAsync(
                "/api/inspection-record",
                TestContext.Current.CancellationToken
            );
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ExplicitScopeNarrowsRecordsAndAnalysesBeforePaginationAndSas(bool admin)
    {
        var allowed = await _db.NewInspectionRecord(installationCode: "kaa");
        var mixedOnly = await _db.NewInspectionRecord(
            installationCode: "KAA",
            inspectionId: "mixed-only"
        );
        var denied = await _db.NewInspectionRecord(installationCode: "NLS", inspectionId: "denied");
        var safeAnalysis = await _db.NewAnalysis(type: "CLOE", inspectionRecords: [allowed]);
        var mixedAnalysis = await _db.NewAnalysis(
            type: "CLOE",
            inspectionRecords: [allowed, mixedOnly, denied]
        );
        foreach (var analysis in new[] { safeAnalysis, mixedAnalysis })
        {
            var run = await _db.NewAnalysisRun(analysis);
            run.Status = AnalysisRunStatus.Succeeded;
            var workflow = await _db.NewWorkflow(
                run,
                workflowType: "cloe",
                outputBlobStorageLocation: _db.NewBlobStorageLocation(
                    blobName: $"{analysis.Id}.jpg"
                )
            );
            workflow.Status = WorkflowStatus.Succeeded;
            workflow.ResultJson = """{"oilLevel":0.7,"confidence":0.9}""";
        }
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);
        UseApplicationRoles(admin ? ["Role.Admin"] : ["Role.Observer.KAA", "Role.Observer.NLS"]);

        foreach (
            var path in new[]
            {
                "/api/inspection-record?AnalysisTypes=CLOE&PageSize=1&InstallationScope=kaa",
                $"/api/inspection-record/id/{allowed.Id}?InstallationScope=kaa",
                $"/api/inspection-record/inspection-id/{allowed.InspectionId}?InstallationScope=kaa",
            }
        )
        {
            _factory.BlobStorageService.SasRequests.Clear();
            using var response = await _client.GetAsync(
                path,
                TestContext.Current.CancellationToken
            );
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal(
                "KAA",
                Assert.Single(response.Headers.GetValues("X-Inspection-Installation-Scope"))
            );
            var json = await response.Content.ReadAsStringAsync(
                TestContext.Current.CancellationToken
            );
            Assert.Contains(safeAnalysis.Id.ToString(), json);
            Assert.Contains($"{safeAnalysis.Id}.jpg", json);
            Assert.DoesNotContain(mixedAnalysis.Id.ToString(), json);
            Assert.DoesNotContain(denied.Id.ToString(), json);
            Assert.DoesNotContain(mixedOnly.Id.ToString(), json);
            Assert.Equal(
                $"{safeAnalysis.Id}.jpg",
                Assert.Single(_factory.BlobStorageService.SasRequests).BlobName
            );
            if (path.StartsWith("/api/inspection-record?"))
            {
                using var page = JsonDocument.Parse(json);
                Assert.Equal(1, page.RootElement.GetProperty("totalCount").GetInt32());
                Assert.Equal(1, page.RootElement.GetProperty("totalPages").GetInt32());
                Assert.Equal(
                    allowed.Id,
                    page.RootElement.GetProperty("items")[0].GetProperty("id").GetGuid()
                );
            }
        }

        foreach (
            var path in new[]
            {
                $"/api/inspection-record/id/{denied.Id}?InstallationScope=KAA",
                $"/api/inspection-record/inspection-id/{denied.InspectionId}?InstallationScope=KAA",
            }
        )
        {
            using var response = await _client.GetAsync(
                path,
                TestContext.Current.CancellationToken
            );
            Assert.Equal(
                admin ? HttpStatusCode.NotFound : HttpStatusCode.Forbidden,
                response.StatusCode
            );
            Assert.False(response.Headers.Contains("X-Inspection-Installation-Scope"));
        }

        using var unscoped = await _client.GetAsync(
            $"/api/inspection-record/id/{allowed.Id}",
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, unscoped.StatusCode);
        Assert.False(unscoped.Headers.Contains("X-Inspection-Installation-Scope"));
        Assert.Contains(
            $"{mixedAnalysis.Id}.jpg",
            await unscoped.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)
        );

        using var multiple = await _client.GetAsync(
            "/api/inspection-record?AnalysisTypes=CLOE&InstallationScope=nls&InstallationScope=kaa&InstallationScope=KAA",
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, multiple.StatusCode);
        Assert.Equal(
            "KAA,NLS",
            Assert.Single(multiple.Headers.GetValues("X-Inspection-Installation-Scope"))
        );
        using var multiplePage = JsonDocument.Parse(
            await multiple.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)
        );
        Assert.Equal(3, multiplePage.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Contains($"{mixedAnalysis.Id}.jpg", multiplePage.RootElement.GetRawText());

        using var conflictingFilter = await _client.GetAsync(
            "/api/inspection-record?InstallationCode=NLS&InstallationScope=KAA",
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, conflictingFilter.StatusCode);
        Assert.Equal(
            "KAA",
            Assert.Single(conflictingFilter.Headers.GetValues("X-Inspection-Installation-Scope"))
        );
        using var emptyPage = JsonDocument.Parse(
            await conflictingFilter.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)
        );
        Assert.Equal(0, emptyPage.RootElement.GetProperty("totalCount").GetInt32());
    }

    [Fact]
    public async Task ExplicitScopeRejectsMalformedOrUnauthorizedCodesWithoutAcknowledgement()
    {
        var record = await _db.NewInspectionRecord(installationCode: "KAA");
        UseApplicationRoles("Role.Observer.KAA");
        foreach (
            var path in new[]
            {
                "/api/inspection-record",
                $"/api/inspection-record/id/{record.Id}",
                $"/api/inspection-record/inspection-id/{record.InspectionId}",
            }
        )
        {
            foreach (
                var malformed in new[] { "", "KA", "KAAX", "K-A", "\u00c5AA", " KAA", "KAA,NLS" }
            )
            {
                using var response = await _client.GetAsync(
                    $"{path}?InstallationScope={Uri.EscapeDataString(malformed)}",
                    TestContext.Current.CancellationToken
                );
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
                Assert.False(response.Headers.Contains("X-Inspection-Installation-Scope"));
            }
            foreach (
                var query in new[]
                {
                    "InstallationScope=NLS",
                    "InstallationScope=KAA&InstallationScope=NLS",
                }
            )
            {
                using var response = await _client.GetAsync(
                    $"{path}?{query}",
                    TestContext.Current.CancellationToken
                );
                Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
                Assert.False(response.Headers.Contains("X-Inspection-Installation-Scope"));
            }
        }
    }
}
