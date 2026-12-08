namespace api.Utilities;

/// <summary>
/// Workflow types whose output is the version of the inspection stored in the anonymized account.
/// Thermal conversions are included even though thermal images are not person-masked.
/// </summary>
public static class AnonymizerWorkflows
{
    public static readonly IReadOnlyList<string> Types =
    [
        "anonymizer",
        "anonymizer-video",
        "anonymizer-acoustic",
        "thermal-conversion",
    ];

    public static bool IsAnonymizer(string workflowType) =>
        Types.Contains(workflowType, StringComparer.OrdinalIgnoreCase);
}
