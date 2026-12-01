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
using Api.Test.Database;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Testcontainers.PostgreSql;
using Xunit;

namespace Api.Test.Controllers;

public class InspectionReadOnlyTests : IAsyncLifetime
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
        UseApplicationRoles("Role.ReadOnly.tst");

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

        UseApplicationRoles("Role.ReadOnly.TST", "Role.ReadOnly.NON");
        var combined = await _client.GetStringAsync(
            $"/api/inspection-record/id/{allowed.Id}",
            TestContext.Current.CancellationToken
        );
        Assert.Contains(mixedAnalysis.Id.ToString(), combined);
    }

    [Fact]
    public async Task ReadOnlyRolesDoNotAuthorizeMutationsOrOtherObserverEndpoints()
    {
        var record = await _db.NewInspectionRecord();
        var analysis = await _db.NewAnalysis(type: "CLOE", inspectionRecords: [record]);
        var run = await _db.NewAnalysisRun(analysis);
        UseApplicationRoles("Role.ReadOnly.TST");

        using var feedback = await _client.PutAsJsonAsync(
            $"/api/feedback/analysis-run/{run.Id}",
            new { isCorrect = true },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, feedback.StatusCode);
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

        foreach (
            var path in new[]
            {
                "/api/inspection-record/stid-tags",
                $"/api/inspection-record/id/{record.Id}/measurement",
                $"/api/inspection-record/id/{record.Id}/thermal-image",
                $"/api/inspection-record/id/{record.Id}/fencilla-image",
                $"/api/analysis-run/id/{run.Id}",
            }
        )
        {
            using var response = await _client.GetAsync(
                path,
                TestContext.Current.CancellationToken
            );
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        // An observer grant elsewhere must not turn a read-only installation into a write grant.
        UseApplicationRoles("Role.ReadOnly.TST", "Role.Observer.NON");
        using var mixedFeedback = await _client.PutAsJsonAsync(
            $"/api/feedback/analysis-run/{run.Id}",
            new { isCorrect = true },
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, mixedFeedback.StatusCode);
        using var measurement = await _client.GetAsync(
            $"/api/inspection-record/id/{record.Id}/measurement",
            TestContext.Current.CancellationToken
        );
        Assert.Equal(HttpStatusCode.Forbidden, measurement.StatusCode);
    }

    [Fact]
    public async Task InspectionReadsAcceptExistingRolesAndRejectMalformedReadOnlyRoles()
    {
        var record = await _db.NewInspectionRecord();
        foreach (var role in new[] { "Role.ReadOnly.TST", "Role.Observer.TST", "Role.Admin" })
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
                "Role.ReadOnly",
                "Role.ReadOnly.TSTX",
                "Role.ReadOnly.TS",
                "Role.ReadOnly.T-T",
                "Role.ReadOnly.\u00c5AA",
                "Role.ReadOnly.TST.extra",
                "Role.readonly.TST",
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
}
