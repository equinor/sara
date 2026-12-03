using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace api.Migrations
{
    /// <inheritdoc />
    public partial class BackfillInspectionResultsFromWorkflows : Migration
    {
        // Mirrors WorkflowResultParser for workflows that succeeded before results were
        // persisted. Rows whose ResultJson cannot be parsed are skipped, not fatal.
        private const string BackfillSql = """
                DO $$
                DECLARE
                    w RECORD;
                    j jsonb;
                BEGIN
                    FOR w IN
                        SELECT wf."Id", wf."WorkflowType", wf."ResultJson",
                               COALESCE(wf."CompletedAt", wf."StartedAt", now()) AS "CreatedAt",
                               air."InspectionRecordsId"
                        FROM "Workflows" wf
                        JOIN "AnalysisRuns" ar ON ar."Id" = wf."AnalysisRunId"
                        JOIN "AnalysisInspectionRecord" air ON air."AnalysesId" = ar."AnalysisId"
                        WHERE wf."Status" = 2
                          AND wf."WorkflowType" IN ('fencilla', 'cloe', 'thermal-reading')
                          AND wf."ResultJson" IS NOT NULL
                          AND NOT EXISTS (
                              SELECT 1 FROM "InspectionResults" r
                              WHERE r."WorkflowId" = wf."Id"
                                AND r."InspectionRecordId" = air."InspectionRecordsId"
                          )
                    LOOP
                        BEGIN
                            j := w."ResultJson"::jsonb;

                            INSERT INTO "InspectionResults"
                                ("Id", "InspectionRecordId", "WorkflowId", "Source", "AnalysisType",
                                 "CreatedAt", "Detection", "Value", "Unit", "DecimalPlaces",
                                 "Confidence", "Warning")
                            VALUES (
                                gen_random_uuid(),
                                w."InspectionRecordsId",
                                w."Id",
                                'Argo',
                                CASE w."WorkflowType"
                                    WHEN 'fencilla' THEN 'Fencilla'
                                    WHEN 'cloe' THEN 'CLOE'
                                    WHEN 'thermal-reading' THEN 'ThermalReading'
                                END,
                                w."CreatedAt",
                                CASE WHEN w."WorkflowType" = 'fencilla'
                                     THEN COALESCE((j->>'isBreak')::boolean, false) END,
                                CASE w."WorkflowType"
                                    WHEN 'cloe' THEN (j->>'oilLevel')::double precision
                                    WHEN 'thermal-reading' THEN (j->>'temperature')::double precision
                                END,
                                CASE w."WorkflowType"
                                    WHEN 'cloe' THEN ''
                                    WHEN 'thermal-reading' THEN '°C'
                                END,
                                NULL,
                                (j->>'confidence')::real,
                                CASE WHEN w."WorkflowType" = 'fencilla'
                                      AND COALESCE((j->>'isBreak')::boolean, false)
                                     THEN 'Breach detected'
                                     ELSE j->>'warning' END
                            );
                        EXCEPTION WHEN OTHERS THEN
                            RAISE WARNING 'Skipping InspectionResult backfill for workflow %: %', w."Id", SQLERRM;
                        END;
                    END LOOP;
                END $$;
                """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(BackfillSql);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""DELETE FROM "InspectionResults" WHERE "Source" = 'Argo';""");
        }
    }
}
