import { Button, Tabs, Typography } from "@equinor/eds-core-react";
import { Navigate, Outlet, useMatch, useNavigate, useParams, useSearchParams } from "react-router";
import styled from "styled-components";
import { useBenchmarkDatasets } from "../../api/benchmarkClient";
import { datasetPath, labellingPath, supportsLabelling } from "../../api/datasetClient";
import { benchmarkProjectPath } from "../benchmarks/benchmarks-components/benchmarkFormatting";
import { ErrorText } from "../../components/Styles";

const Heading = styled.div`
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.5rem 0;
`;

export default function DatasetProject() {
  const { datasetId = "" } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const labelling = Boolean(useMatch("/datasets/:datasetId/labelling"));
  const overview = Boolean(useMatch("/datasets/:datasetId"));
  const catalog = useBenchmarkDatasets(30_000);
  const project = catalog.data?.find((item) => item.id === datasetId);
  if (!project)
    return (
      <ErrorText>
        {catalog.error?.message ?? (catalog.isLoading ? "Loading project…" : "Project not found")}
      </ErrorText>
    );
  const canLabel = supportsLabelling(project.format);
  if (overview) return <Outlet context={project} />;
  if (!canLabel && labelling) return <Navigate to={benchmarkProjectPath(datasetId)} replace />;

  function switchTab(index: string | number) {
    const search = new URLSearchParams();
    for (const key of ["version", "split"]) {
      const value = params.get(key);
      if (value) search.set(key, value);
    }
    navigate({
      pathname: Number(index) === 0 ? benchmarkProjectPath(datasetId) : labellingPath(datasetId),
      search: search.toString(),
    });
  }

  return (
    <>
      <Heading>
        <Button variant="ghost" onClick={() => navigate(datasetPath(datasetId))}>
          ← Project overview
        </Button>
        <Typography variant="h4">{project.label}</Typography>
      </Heading>
      <Tabs activeTab={labelling ? 1 : 0} onChange={switchTab}>
        <Tabs.List>
          <Tabs.Tab>Benchmarks</Tabs.Tab>
          {canLabel && <Tabs.Tab>Labelling</Tabs.Tab>}
        </Tabs.List>
        <Tabs.Panels>
          <Tabs.Panel>{!labelling && <Outlet context={project} />}</Tabs.Panel>
          {canLabel && (
            <Tabs.Panel style={{ padding: 0 }}>
              {labelling && <Outlet context={project} />}
            </Tabs.Panel>
          )}
        </Tabs.Panels>
      </Tabs>
    </>
  );
}
