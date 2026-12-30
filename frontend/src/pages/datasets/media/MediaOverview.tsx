import { useEffect, useLayoutEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import { Button, Progress, Typography } from "@equinor/eds-core-react";
import { useMediaList, useMediaSummary, useRefreshMedia } from "../../../api/mediaClient";
import { PAGE_SIZE_OPTIONS } from "../../../utils/usePagedList";
import PaginationFooter from "../../../components/PaginationFooter";
import { ErrorText, FilterSelect } from "../../../components/Styles";
import { DatasetStatus } from "../DatasetStatus";
import MediaStats from "./MediaStats";
import Filters from "./MediaFilters";
import MediaTable from "./MediaTable";
import styled from "styled-components";

const Header = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding-top: 0.75rem;
  > div {
    width: 9rem;
  }
  > h4 {
    margin-right: auto;
  }
`;

export interface ReturnPosition {
  scroll: number;
  id: string;
  path: string;
}
interface Props {
  path: string;
  versions: string[];
  version: string;
  position?: ReturnPosition;
  remember: (p: ReturnPosition) => void;
}

export default function MediaOverview({ path, versions, version, position, remember }: Props) {
  const [params, setParams] = useSearchParams();
  const { data: summary, error } = useMediaSummary(path);
  const refresh = useRefreshMedia(path);
  const list = useMediaList(path);
  const page = list.response;
  const next = page?.next;
  const ready = !!page && !!summary;
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    if (position?.path === path) window.scrollTo(0, position.scroll);
  }, [ready, position, path]);
  useEffect(() => {
    if (page && page.pageNumber > Math.max(1, page.totalPages))
      list.setPage(Math.max(1, page.totalPages));
  }, [page, list.setPage]);

  function open(split: string, id: number) {
    remember({ scroll: window.scrollY, id: `${split}:${id}`, path });
    const url = new URLSearchParams(params);
    url.set("version", version);
    url.set("mediaSplit", split);
    url.set("image", String(id));
    setParams(url);
    window.scrollTo(0, 0);
  }
  return (
    <>
      <Header>
        <Typography variant="h4">Labelling</Typography>
        <FilterSelect
          id="labelling-version"
          label="Version"
          value={version}
          onChange={(e) => setParams({ version: e.target.value })}
        >
          {versions.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </FilterSelect>
        {summary && <DatasetStatus status={summary.status} />}
        <Button variant="ghost" onClick={() => refresh()}>
          Refresh
        </Button>
        <Button
          variant="outlined"
          onClick={() => setParams({ folder: "raw-source-data", version })}
        >
          Browse source media
        </Button>
        {summary?.status === "draft" && (
          <Button
            disabled={!next || list.loading}
            onClick={() => next && open(next.split, next.resumeId)}
          >
            Continue labelling
          </Button>
        )}
      </Header>
      {error && <ErrorText>{error.message}</ErrorText>}
      {summary && (
        <>
          <MediaStats
            summary={summary}
            stage={list.filters.stage}
            select={(stage) => list.setFilters({ stage })}
          />
          <Filters summary={summary} filters={list.filters} update={list.setFilters} />
        </>
      )}
      {list.error && <ErrorText>{list.error}</ErrorText>}
      {list.initialLoading && <Progress.Circular size={32} />}
      {page && summary && (
        <>
          <MediaTable
            path={path}
            items={page.items}
            locked={summary.status === "published"}
            filters={list.filters}
            update={list.setFilters}
            open={open}
            selected={position?.path === path ? position.id : undefined}
          />
          {!page.totalCount && <Typography>No media match these filters.</Typography>}
        </>
      )}
      <PaginationFooter
        hasResponse={!!page}
        pageNumber={list.pageNumber}
        pageSize={list.pageSize}
        totalCount={page?.totalCount ?? null}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        disabled={list.loading}
        loading={list.loading}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
      />
    </>
  );
}
