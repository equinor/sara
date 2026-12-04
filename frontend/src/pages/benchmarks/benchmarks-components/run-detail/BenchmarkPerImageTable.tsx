import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Button, Icon, Table, Typography } from "@equinor/eds-core-react";
import { arrow_down, arrow_up, unfold_more } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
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
import BenchmarkColumnFiltersBar from "./BenchmarkColumnFiltersBar";
import {
  buildPerImageSearchParams,
  cycleSortState,
  DEFAULT_PAGE_NUMBER,
  PAGE_SIZE_OPTIONS,
  parseColumnFilters,
  parseOutcomeFilter,
  parsePageNumber,
  parsePageSize,
  parseSortState,
  type ColumnRangeFilterMap,
  type ImageOutcomeFilter,
  type PerImageSortState,
} from "./benchmarkPerImageParams";
import {
  isNumericColumn,
  matchesColumnFilters,
  sortPerImageRows,
} from "./benchmarkPerImageTableLogic";

const SortHeaderButton = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0;
  border: none;
  background: transparent;
  color: ${(p) =>
    p.$active
      ? tokens.colors.interactive.primary__resting.hex
      : "inherit"};
  font: inherit;
  font-weight: inherit;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    color: ${tokens.colors.interactive.primary__resting.hex};
  }
`;

const SortIconWrap = styled.span<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  opacity: ${(p) => (p.$active ? 1 : 0.45)};
`;

interface SortableHeaderCellProps {
  columnKey: string;
  label: string;
  sort: PerImageSortState | null;
  onToggleSort: (columnKey: string) => void;
}

function SortableHeaderCell({
  columnKey,
  label,
  sort,
  onToggleSort,
}: SortableHeaderCellProps) {
  const isActive = sort?.key === columnKey;
  const ariaSort = !isActive
    ? "none"
    : sort.direction === "asc"
      ? "ascending"
      : "descending";
  const iconData = !isActive
    ? unfold_more
    : sort.direction === "asc"
      ? arrow_up
      : arrow_down;

  return (
    <Table.Cell aria-sort={ariaSort}>
      <SortHeaderButton
        type="button"
        $active={isActive}
        onClick={() => onToggleSort(columnKey)}
      >
        <span>{label}</span>
        <SortIconWrap $active={isActive}>
          <Icon data={iconData} size={16} />
        </SortIconWrap>
      </SortHeaderButton>
    </Table.Cell>
  );
}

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

  const numericColumns = useMemo(
    () => columns.filter(isNumericColumn),
    [columns]
  );
  const numericColumnKeys = useMemo(
    () => new Set(numericColumns.map((col) => col.key)),
    [numericColumns]
  );

  const filter = parseOutcomeFilter(searchParams.get("filter"));
  const pageNumber = parsePageNumber(searchParams.get("page"));
  const pageSize = parsePageSize(searchParams.get("pageSize"));
  const sort = parseSortState(searchParams.get("sort"));
  const columnFilters = useMemo(
    () => parseColumnFilters(searchParams, numericColumnKeys),
    [searchParams, numericColumnKeys]
  );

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

  const filteredAndSorted = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = items.filter((row) => {
      if (filter === "failed" && row.passed) return false;
      if (filter === "passed" && !row.passed) return false;
      if (filter === "missed" && !row.missed) return false;
      if (filter === "fp" && !row.false_positive) return false;
      if (!matchesColumnFilters(row, numericColumns, columnFilters)) {
        return false;
      }
      if (query) {
        const video =
          typeof row.attributes?.video === "string"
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

    return sortPerImageRows(filtered, sort);
  }, [items, filter, numericColumns, columnFilters, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(pageNumber, totalPages);
  const pageItems = filteredAndSorted.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );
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

  const handleColumnFiltersChange = (nextColumnFilters: ColumnRangeFilterMap) => {
    setSearchParams(
      (current) =>
        buildPerImageSearchParams(current, {
          columnFilters: nextColumnFilters,
          page: DEFAULT_PAGE_NUMBER,
        }),
      { replace: true }
    );
  };

  const handleToggleSort = (columnKey: string) => {
    const nextSort = cycleSortState(sort, columnKey);
    setSearchParams((current) =>
      buildPerImageSearchParams(current, {
        sort: nextSort,
        page: DEFAULT_PAGE_NUMBER,
      })
    );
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
    <DashboardPanel
      title={`Per-image results (${filteredAndSorted.length} / ${items.length})`}
    >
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

      <BenchmarkColumnFiltersBar
        columns={numericColumns}
        filters={columnFilters}
        onChange={handleColumnFiltersChange}
      />

      <TableScroller>
        <Table style={{ width: "100%" }}>
          <Table.Head>
            <Table.Row>
              <SortableHeaderCell
                columnKey="image_id"
                label="Image ID"
                sort={sort}
                onToggleSort={handleToggleSort}
              />
              {hasVideo && (
                <SortableHeaderCell
                  columnKey="video"
                  label="Video"
                  sort={sort}
                  onToggleSort={handleToggleSort}
                />
              )}
              {hasFrameIndex && (
                <SortableHeaderCell
                  columnKey="frame_index"
                  label="Frame"
                  sort={sort}
                  onToggleSort={handleToggleSort}
                />
              )}
              <SortableHeaderCell
                columnKey="file_name"
                label="File"
                sort={sort}
                onToggleSort={handleToggleSort}
              />
              <SortableHeaderCell
                columnKey="status"
                label="Status"
                sort={sort}
                onToggleSort={handleToggleSort}
              />
              {columns.map((col) => (
                <SortableHeaderCell
                  key={col.key}
                  columnKey={col.key}
                  label={col.label}
                  sort={sort}
                  onToggleSort={handleToggleSort}
                />
              ))}
              <Table.Cell>Compare</Table.Cell>
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {pageItems.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={totalColumns}>
                  <Typography variant="body_short">
                    No images match this filter.
                  </Typography>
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
        totalCount={filteredAndSorted.length}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        disabled={false}
        loading={false}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        resetKey={`${searchParams.toString()}-${search}-${safePage}`}
      />
    </DashboardPanel>
  );
}
