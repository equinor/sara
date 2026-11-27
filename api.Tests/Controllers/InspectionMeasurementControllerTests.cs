using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;
using api.Controllers.Models;
using api.Database.Context;
using api.Database.Models;
using Api.Test.Database;
using Microsoft.EntityFrameworkCore;
using Testcontainers.PostgreSql;
using Xunit;

namespace Api.Test.Controllers;

public class InspectionMeasurementControllerTests : IAsyncLifetime
{
    private PostgreSqlContainer _container = null!;
    private TestWebApplicationFactory<Program> _factory = null!;
    private SaraDbContext _context = null!;
    private HttpClient _client = null!;
    private string _measurementUrl = null!;

    public async ValueTask InitializeAsync()
    {
        (_container, string connectionString) =
            await TestSetupHelpers.ConfigurePostgreSqlDatabase();
        _factory = TestSetupHelpers.ConfigureWebApplicationFactory(connectionString);
        _context = TestSetupHelpers.ConfigurePostgreSqlContext(connectionString);
        var record = await new DatabaseUtilities(_context).NewInspectionRecord(
            blobName: "measurement.json",
            inspectionType: "CO2Measurement"
        );
        _measurementUrl = $"/api/inspection-record/id/{record.Id}/measurement";
        _client = TestSetupHelpers.ConfigureHttpClient(_factory);
    }

    public async ValueTask DisposeAsync()
    {
        _client.Dispose();
        await _context.DisposeAsync();
        await _factory.DisposeAsync();
        await _container.DisposeAsync();
    }

    [Theory]
    [InlineData("""{"value":412.5,"unit":"ppm"}""", null)]
    [InlineData("""{"value":412.5,"unit":"ppm","decimal_places":1}""", 1)]
    [InlineData("""{"value":412.5,"unit":"ppm","decimal_places":-1}""", null)]
    public async Task GetMeasurement_ReturnsValueAndUnit(string blobContent, int? decimalPlaces)
    {
        _factory.BlobStorageService.BlobContent = blobContent;

        var measurement = await _client.GetFromJsonAsync<InspectionMeasurementDto>(
            _measurementUrl,
            TestContext.Current.CancellationToken
        );

        Assert.Equal(new InspectionMeasurementDto(412.5, "ppm", decimalPlaces), measurement);
    }

    [Fact]
    public async Task GetMeasurement_PrefersStoredResultOverBlob()
    {
        _factory.BlobStorageService.BlobContent = """{"value":"invalid","unit":"ppm"}""";
        var record = await _context.InspectionRecords.SingleAsync(
            TestContext.Current.CancellationToken
        );
        _context.InspectionResults.Add(
            new InspectionResult
            {
                InspectionRecord = record,
                Source = ResultSource.Isar,
                AnalysisType = AnalysisTypeEnum.InspectionValue,
                Value = 398.25,
                Unit = "ppm",
                DecimalPlaces = 2,
            }
        );
        await _context.SaveChangesAsync(TestContext.Current.CancellationToken);

        var measurement = await _client.GetFromJsonAsync<InspectionMeasurementDto>(
            _measurementUrl,
            TestContext.Current.CancellationToken
        );

        Assert.Equal(new InspectionMeasurementDto(398.25, "ppm", 2), measurement);
    }

    [Fact]
    public async Task GetMeasurement_RejectsInvalidMeasurement()
    {
        _factory.BlobStorageService.BlobContent = """{"value":"invalid","unit":"ppm"}""";

        using var response = await _client.GetAsync(
            _measurementUrl,
            TestContext.Current.CancellationToken
        );

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }
}
