import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Button, Table, Typography } from "@equinor/eds-core-react";
import type {
  BenchmarkImageResult,
  BenchmarkPerImageColumn,
} from "../../../../api/benchmarkClient";
import DashboardPanel from "../../../../components/DashboardPanel";
import PaginationFooter from "../../../../components/PaginationFooter";
import SegmentedToggle from "../../../../components/SegmentedToggle";
import StatusChip from "../../../../components/StatusChip";
import { FilterBar, FilterSearch, TableScroller } from "../../../../components/Styles";
import { formatMetricValue } from "../benchmarkFormatting";
import {
  buildPerImageSearchParams,
  DEFAULT_PAGE_NUMBER,
  PAGE_SIZE_OPTIONS,
  parseOutcomeFilter,
  parsePageNumber,
  parsePageSize,
  type ImageOutcomeFilter,
} from "./benchmarkPerImageParams";

interface BenchmarkPerImageTableProps {
  columns: BenchmarkPerImageColumn[];
  items: BenchmarkImageResult[];
  onSelectImage: (imageId: number) => void;
}

export default function BenchmarkPerImageTable({
  columns,
  items,
  onSelectImage,
}: BenchmarkPerImageTableProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");

  const filter = parseOutcomeFilter(searchParams.get("filter"));
  const pageNumber = parsePageNumber(searchParams.get("page"));
  const pageSize = parsePageSize(searchParams.get("pageSize"));

  const counts = useMemo(() => {
    let failed = 0;
    let missed = 0;
    let fp = 0;
    let passed = 0;
    for (const row of items) {
      if (row.passed) passed += 1;
      else failed += 1;
      if (row.missed) missed += 1;
      if (row.false_positive) fp += 1;
    }
    return { all: items.length, failed, missed, fp, passed };
  }, [items]);

  const hasVideo = useMemo(
    () => items.some((row) => typeof row.attributes?.video === "string"),
    [items]
  );
  const hasFrameIndex = useMemo(
    () => items.some((row) => typeof row.attributes?.frame_index === "number"),
    [items]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((row) => {
      if (filter === "failed" && row.passed) return false;
      if (filter === "passed" && !row.passed) return false;
      if (filter === "missed" && !row.missed) return false;
      if (filter === "fp" && !row.false_positive) return false;
      if (query) {
        const video = typeof row.attributes?.video === "string"
          ? row.attributes.video.toLowerCase()
          : "";
        if (
          !row.file_name.toLowerCase().includes(query) &&
          !String(row.image_id).includes(query) &&
          !video.includes(query)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(pageNumber, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const totalColumns =
    4 + columns.length + (hasVideo ? 1 : 0) + (hasFrameIndex ? 1 : 0);

  const handleFilterChange = (nextFilter: ImageOutcomeFilter) => {
    if (nextFilter === filter) return;
    setSearchParams((current) =>
      buildPerImageSearchParams(current, {
        filter: nextFilter,
        page: DEFAULT_PAGE_NUMBER,
      })
    );
  };

  const handleSearchChange = (nextSearch: string) => {
    setSearch(nextSearch);
    if (searchParams.has("page")) {
      setSearchParams(
        (current) =>
          buildPerImageSearchParams(current, { page: DEFAULT_PAGE_NUMBER }),
        { replace: true }
      );
    }
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage === safePage) return;
    setSearchParams((current) =>
      buildPerImageSearchParams(current, { page: nextPage })
    );
  };

  const handlePageSizeChange = (nextPageSize: number) => {
    if (nextPageSize === pageSize) return;
    setSearchParams((current) =>
      buildPerImageSearchParams(current, {
        pageSize: nextPageSize,
        page: DEFAULT_PAGE_NUMBER,
      })
    );
  };

  return (
    <DashboardPanel title={`Per-image results (${filtered.length} / ${items.length})`}>
      <FilterBar style={{ alignItems: "center" }}>
        <div style={{ flex: "0 0 auto" }}>
          <SegmentedToggle<ImageOutcomeFilter>
            value={filter}
            onChange={handleFilterChange}
            options={[
              { value: "all", label: `All (${counts.all})` },
              { value: "failed", label: `Failed (${counts.failed})` },
              { value: "missed", label: `Missed (${counts.missed})` },
              { value: "fp", label: `FP (${counts.fp})` },
              { value: "passed", label: `Passed (${counts.passed})` },
            ]}
          />
        </div>
        <FilterSearch
          id="benchmark-image-search"
          label="Search file or image ID"
          placeholder="Search filename or ID"
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
        />
      </FilterBar>

      <TableScroller>
        <Table style={{ width: "100%" }}>
          <Table.Head>
            <Table.Row>
              <Table.Cell>Image ID</Table.Cell>
              {hasVideo && <Table.Cell>Video</Table.Cell>}
              {hasFrameIndex && <Table.Cell>Frame</Table.Cell>}
              <Table.Cell>File</Table.Cell>
              <Table.Cell>Status</Table.Cell>
              {columns.map((col) => (
                <Table.Cell key={col.key}>{col.label}</Table.Cell>
              ))}
              <Table.Cell>Compare</Table.Cell>
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {pageItems.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={totalColumns}>
                  <Typography variant="body_short">No images match this filter.</Typography>
                </Table.Cell>
              </Table.Row>
            ) : (
              pageItems.map((row) => (
                <Table.Row
                  key={row.image_id}
                  onClick={() => onSelectImage(row.image_id)}
                  style={{ cursor: "pointer" }}
                >
                  <Table.Cell>{row.image_id}</Table.Cell>
                  {hasVideo && (
                    <Table.Cell>
                      {typeof row.attributes?.video === "string"
                        ? row.attributes.video
                        : "–"}
                    </Table.Cell>
                  )}
                  {hasFrameIndex && (
                    <Table.Cell>
                      {typeof row.attributes?.frame_index === "number"
                        ? row.attributes.frame_index
                        : "–"}
                    </Table.Cell>
                  )}
                  <Table.Cell>{row.file_name}</Table.Cell>
                  <Table.Cell>
                    <StatusChip status={row.passed ? "Succeeded" : "Failed"} />
                  </Table.Cell>
                  {columns.map((col) => (
                    <Table.Cell key={col.key}>
                      {formatMetricValue(row.values[col.key], col.format)}
                    </Table.Cell>
                  ))}
                  <Table.Cell>
                    <Button
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectImage(row.image_id);
                      }}
                    >
                      Compare
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </TableScroller>

      <PaginationFooter
        hasResponse
        pageNumber={safePage}
        pageSize={pageSize}
        totalCount={filtered.length}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        disabled={false}
        loading={false}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        resetKey={`${filter}-${search}-${pageSize}-${safePage}`}
      />
    </DashboardPanel>
  );
}
