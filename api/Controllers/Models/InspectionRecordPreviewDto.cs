namespace api.Controllers.Models;

public record InspectionRecordPreviewDto(Uri Url, string MediaType, DateTimeOffset ExpiresAt);
