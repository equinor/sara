using System.Text.Json;
using api.Database.Models;
using api.Services.ResultHandlers.WorkflowResultHandlers;
using Xunit;

namespace Api.Test.Services.ResultHandlers.WorkflowResultHandlers;

public class WorkflowResultParserTests
{
    [Fact]
    public void Parse_Fencilla_StoresBreachAsDetection()
    {
        var workflowResult = WorkflowResultParser.Parse(
            "fencilla",
            """{"isBreak":true,"confidence":0.9,"warning":"ignored"}"""
        );

        Assert.Equal(
            new ParsedWorkflowResult(
                AnalysisTypeEnum.Fencilla,
                Detection: true,
                Confidence: 0.9f,
                Warning: "Breach detected"
            ),
            workflowResult
        );
    }

    [Fact]
    public void Parse_Cloe_StoresOilLevelAsValue()
    {
        var workflowResult = WorkflowResultParser.Parse(
            "cloe",
            """{"oilLevel":0.42,"confidence":0.5}"""
        );

        Assert.Equal(
            new ParsedWorkflowResult(
                AnalysisTypeEnum.CLOE,
                Value: 0.42,
                Unit: "",
                Confidence: 0.5f
            ),
            workflowResult
        );
    }

    [Fact]
    public void Parse_ThermalReading_StoresTemperatureAsValue()
    {
        var workflowResult = WorkflowResultParser.Parse(
            "thermal-reading",
            """{"temperature":21.5,"warning":"hot"}"""
        );

        Assert.Equal(
            new ParsedWorkflowResult(
                AnalysisTypeEnum.ThermalReading,
                Value: 21.5,
                Unit: "°C",
                Warning: "hot"
            ),
            workflowResult
        );
    }

    [Theory]
    [InlineData("fencilla", true)]
    [InlineData("CLOE", true)]
    [InlineData("anonymizer", false)]
    public void IsSupportedWorkflow_OnlyForResultWorkflows(string workflowType, bool expected)
    {
        Assert.Equal(expected, WorkflowResultParser.IsSupportedWorkflow(workflowType));
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("null")]
    public void Parse_InvalidJson_Throws(string json)
    {
        Assert.Throws<JsonException>(() => WorkflowResultParser.Parse("fencilla", json));
    }
}
