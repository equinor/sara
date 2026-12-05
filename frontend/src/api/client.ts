import { getAppConfig, createLoginRequest } from "../authConfig";
import { apiUrl } from "../utils/routing";
import type { IPublicClientApplication } from "@azure/msal-browser";

let msalInstance: IPublicClientApplication | null = null;

export function setMsalInstance(instance: IPublicClientApplication) {
  msalInstance = instance;
}

async function getAccessToken(): Promise<string> {
  if (!msalInstance) throw new Error("MSAL not initialized");

  const accounts = msalInstance.getAllAccounts();
  if (accounts.length === 0) throw new Error("No accounts found");

  const response = await msalInstance.acquireTokenSilent({
    ...createLoginRequest(getAppConfig()),
    account: msalInstance.getActiveAccount() ?? accounts[0],
  });
  return response.accessToken;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const isFormData = options.body instanceof FormData;
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${response.status}: ${text}`);
  }
  if (response.status === 204) return undefined as unknown as T;
  const contentType = response.headers.get("content-type");
  if (contentType?.includes("application/json")) {
    return response.json();
  }
  return response.text() as unknown as T;
}

// --- Shared types ---

export interface BlobStorageLocation {
  storageAccount: string;
  blobContainer: string;
  blobName: string;
}

export interface PagedResponse<T> {
  items: T[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export type AnalysisGroupStatus = "Pending" | "Complete" | "TimedOut";
export type AnalysisRunStatus =
  | "Pending"
  | "InProgress"
  | "Succeeded"
  | "Failed"
  | "Skipped";
export type WorkflowStatus =
  | "Pending"
  | "InProgress"
  | "Succeeded"
  | "Failed"
  | "Skipped";

export enum AnalysisType {
  Fencilla = "Fencilla",
  CLOE = "CLOE",
  ThermalReading = "ThermalReading",
  CO2 = "CO2",
  Anonymize = "Anonymize",
  Passthrough = "Passthrough",
}

// --- Domain types ---

export interface Position {
  x: number;
  y: number;
  z: number;
}

export interface Orientation {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Pose {
  position: Position;
  orientation: Orientation;
}

export interface AnalysisGroupRef {
  analysisGroupId: string;
  analysisGroupSize: number;
  analysisGroupAnalyses: string[];
}

export interface InspectionRecord {
  id: string;
  inspectionId: string;
  flotillaMissionId?: string | null;
  installationCode: string;
  blobStorageLocation: BlobStorageLocation;
  createdAt: string;
  inspectionType?: string | null;
  tag?: string | null;
  targetPosition?: Position | null;
  robotPose?: Pose | null;
  inspectionDescription?: string | null;
  robotName?: string | null;
  timestamp?: string | null;
  analysisGroupId?: string | null;
  analyses?: Analysis[];
  results?: InspectionResult[];
}

export type ResultSource = "Isar" | "Argo";

export interface InspectionResult {
  id: string;
  inspectionRecordId: string;
  workflowId?: string | null;
  source: ResultSource;
  analysisType: string;
  createdAt: string;
  detection?: boolean | null;
  value?: number | null;
  unit?: string | null;
  decimalPlaces?: number | null;
  confidence?: number | null;
  warning?: string | null;
}

export interface WorkflowWithoutSAS {
  id: string;
  analysisRunId: string;
  stepNumber: number;
  workflowType: string;
  inputBlobStorageLocations: BlobStorageLocation[];
  status: WorkflowStatus;
  argoWorkflowName?: string | null;
  argoWorkflowUid?: string | null;
  argoNodeId?: string | null;
  outputBlobStorageLocation?: BlobStorageLocation | null;
  resultJson?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  errorMessage?: string | null;
  analysisRun?: AnalysisRun;
}

export interface Workflow {
  id: string;
  analysisRunId: string;
  stepNumber: number;
  workflowType: string;
  status: WorkflowStatus;
  argoWorkflowName?: string | null;
  argoWorkflowUid?: string | null;
  argoNodeId?: string | null;
  outputBlobSAS?: string | null;
  resultJson?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  errorMessage?: string | null;
  analysisRun?: AnalysisRun;
}

export interface AnalysisRun {
  id: string;
  analysisId: string;
  runNumber: number;
  status: AnalysisRunStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  workflows?: WorkflowWithoutSAS[];
  analysis?: Analysis;
}

export interface FeedbackHistory {
  id: string;
  analysisRunId: string;
  analysisId: string;
  analysisType: string;
  runNumber: number;
  runStatus: AnalysisRunStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  isCorrect: boolean;
}

export interface FeedbackAnalysisTypeStat {
  analysisType: string;
  totalRuns: number;
  reviewed: number;
  correct: number;
  incorrect: number;
  correctnessRate: number;
  reviewRate: number;
}

export interface FeedbackTrendBucket {
  bucketStart: string;
  bucketEnd: string;
  correct: number;
  incorrect: number;
}

export interface FeedbackTrendAnalysisTypeStat {
  analysisType: string;
  correct: number;
  incorrect: number;
}

export interface FeedbackTrendBucketDetails {
  bucketStart: string;
  bucketEnd: string;
  perAnalysisType: FeedbackTrendAnalysisTypeStat[];
}

export interface FeedbackSummary {
  windowHours: number;
  since: string;
  generatedAt: string;
  totalRuns: number;
  reviewed: number;
  correct: number;
  incorrect: number;
  correctnessRate: number;
  reviewRate: number;
  perAnalysisType: FeedbackAnalysisTypeStat[];
  trend: FeedbackTrendBucket[];
}

export interface Analysis {
  id: string;
  analysisType: string;
  createdAt: string;
  anonymizedSAS: string;
  visualizedSAS: string;
  analysisGroupId?: string | null;
  analysisGroup?: AnalysisGroup | null;
  inspectionRecords?: InspectionRecord[];
  runs?: AnalysisRun[];
}

export interface AnalysisGroup {
  id: string;
  groupId: string;
  expectedSize: number;
  status: AnalysisGroupStatus;
  timeoutAt?: string | null;
  inspectionRecords?: InspectionRecord[];
  analyses?: Analysis[];
}



export interface ImageCoordinate {
  x: number;
  y: number;
}

export interface ReferencePolygonMetadata {
  id: string;
  tagId: string;
  installationCode: string;
  inspectionDescription: string;
  dateCreated: string;
  referenceImageBlobStorageLocation: BlobStorageLocation;
  polygon: ImageCoordinate[];
  sourceAnalysisType: AnalysisType;
}

export interface BlobDirectoryInput {
  blobContainer: string;
  blobName: string;
}

export interface ReferencePolygonMetadataInput {
  tagId: string;
  installationCode: string;
  inspectionDescription: string;
  referenceBlobStorageDirectory: BlobDirectoryInput;
  polygon: ImageCoordinate[];
  sourceAnalysisType: AnalysisType;
}

// --- Inspection Records ---

export interface InspectionRecordFilterOptions {
  inspectionTypes: string[];
  robotNames: string[];
}

export interface InspectionRecordParams {
  inspectionId?: string;
  tag?: string;
  installationCode?: string;
  inspectionTypes?: string[];
  robotNames?: string[];
  minCreationTime?: string;
  maxCreationTime?: string;
}

function pagedQuery(
  pageNumber: number,
  pageSize: number,
  extra: Record<string, string | string[] | undefined> = {}
): string {
  const params = new URLSearchParams({
    PageNumber: String(pageNumber),
    PageSize: String(pageSize),
  });
  for (const [k, v] of Object.entries(extra)) {
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item !== "") params.append(k, item);
      }
    } else if (v != null && v !== "") {
      params.set(k, v);
    }
  }
  return params.toString();
}

export async function getInspectionRecords(
  pageNumber = 1,
  pageSize = 25,
  filters: InspectionRecordParams = {},
  signal?: AbortSignal
): Promise<PagedResponse<InspectionRecord>> {
  const q = pagedQuery(pageNumber, pageSize, {
    InspectionId: filters.inspectionId,
    Tag: filters.tag,
    InstallationCode: filters.installationCode,
    InspectionTypes: filters.inspectionTypes,
    RobotNames: filters.robotNames,
    MinCreationTime: filters.minCreationTime,
    MaxCreationTime: filters.maxCreationTime,
  });
  return apiFetch(apiUrl(`/api/inspection-record?${q}`), { signal });
}

export async function getInspectionRecordFilterOptions(
  signal?: AbortSignal
): Promise<InspectionRecordFilterOptions> {
  return apiFetch(apiUrl("/api/inspection-record/filter-options"), { signal });
}

export type InspectionRecordPreviewMediaType = "Image" | "Video";

export interface InspectionRecordPreview {
  url: string;
  mediaType: InspectionRecordPreviewMediaType;
  expiresAt: string;
}

export async function getInspectionRecord(id: string, signal?: AbortSignal): Promise<InspectionRecord> {
  return apiFetch(apiUrl(`/api/inspection-record/id/${encodeURIComponent(id)}`), { signal });
}

export async function getInspectionRecordPreview(
  id: string,
  signal?: AbortSignal
): Promise<InspectionRecordPreview> {
  return apiFetch(apiUrl(`/api/inspection-record/id/${encodeURIComponent(id)}/preview`), { signal });
}

export interface CreateInspectionRecordRequest {
  inspectionId: string;
  installationCode: string;
  blobStorageLocation: BlobStorageLocation;
  inspectionType?: string;
  tag?: string;
  inspectionDescription?: string;
  robotName?: string;
  timestamp?: string;
  requiredAnalysis?: string[];
  analysisGroup?: AnalysisGroupRef;
}

export async function createInspectionRecord(
  request: CreateInspectionRecordRequest
): Promise<InspectionRecord> {
  return apiFetch(apiUrl("/api/inspection-record"), {
    method: "POST",
    body: JSON.stringify(request),
  });
}

export async function deleteInspectionRecord(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/inspection-record/id/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
}

// --- Analyses ---

export interface AnalysisParams {
  name?: string;
  analysisGroupId?: string;
  inspectionRecordId?: string;
  createdSince?: string;
  createdUntil?: string;
}

export async function getAnalyses(
  pageNumber = 1,
  pageSize = 25,
  filters: AnalysisParams = {},
  signal?: AbortSignal
): Promise<PagedResponse<Analysis>> {
  const q = pagedQuery(pageNumber, pageSize, {
    AnalysisType: filters.name,
    AnalysisGroupId: filters.analysisGroupId,
    InspectionRecordId: filters.inspectionRecordId,
    CreatedSince: filters.createdSince,
    CreatedUntil: filters.createdUntil,
  });
  return apiFetch(apiUrl(`/api/analysis?${q}`), { signal });
}

export async function getAnalysis(id: string, signal?: AbortSignal): Promise<Analysis> {
  return apiFetch(apiUrl(`/api/analysis/id/${encodeURIComponent(id)}`), { signal });
}

export async function rerunAnalysis(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/analysis/id/${encodeURIComponent(id)}/rerun`), {
    method: "POST",
  });
}

export async function deleteAnalysis(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/analysis/id/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
}

// --- Analysis Groups ---

export interface AnalysisGroupParams {
  groupId?: string;
  status?: AnalysisGroupStatus;
  timeoutSince?: string;
  timeoutUntil?: string;
}

export async function getAnalysisGroups(
  pageNumber = 1,
  pageSize = 25,
  filters: AnalysisGroupParams = {},
  signal?: AbortSignal
): Promise<PagedResponse<AnalysisGroup>> {
  const q = pagedQuery(pageNumber, pageSize, {
    GroupId: filters.groupId,
    Status: filters.status,
    TimeoutSince: filters.timeoutSince,
    TimeoutUntil: filters.timeoutUntil,
  });
  return apiFetch(apiUrl(`/api/analysis-group?${q}`), { signal });
}

export async function getAnalysisGroup(id: string, signal?: AbortSignal): Promise<AnalysisGroup> {
  return apiFetch(apiUrl(`/api/analysis-group/id/${encodeURIComponent(id)}`), { signal });
}

export async function deleteAnalysisGroup(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/analysis-group/id/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
}

// --- Analysis Runs ---

export interface AnalysisRunParams {
  analysisId?: string;
  analysisType?: string;
  status?: AnalysisRunStatus;
  startedSince?: string;
  startedUntil?: string;
}

export async function getAnalysisRuns(
  pageNumber = 1,
  pageSize = 25,
  filters: AnalysisRunParams = {},
  signal?: AbortSignal
): Promise<PagedResponse<AnalysisRun>> {
  const q = pagedQuery(pageNumber, pageSize, {
    AnalysisId: filters.analysisId,
    AnalysisType: filters.analysisType,
    Status: filters.status,
    StartedSince: filters.startedSince,
    StartedUntil: filters.startedUntil,
  });
  return apiFetch(apiUrl(`/api/analysis-run?${q}`), { signal });
}

export async function getAnalysisRun(id: string, signal?: AbortSignal): Promise<AnalysisRun> {
  return apiFetch(apiUrl(`/api/analysis-run/id/${encodeURIComponent(id)}`), { signal });
}

export async function deleteAnalysisRun(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/analysis-run/id/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
}

// --- Feedback ---

export interface FeedbackParams {
  analysisType?: string;
  isCorrect?: string;
  startedSince?: string;
  startedUntil?: string;
}

export async function getFeedbackHistory(
  pageNumber = 1,
  pageSize = 25,
  filters: FeedbackParams = {},
  signal?: AbortSignal
): Promise<PagedResponse<FeedbackHistory>> {
  const q = pagedQuery(pageNumber, pageSize, {
    AnalysisType: filters.analysisType,
    IsCorrect: filters.isCorrect,
    StartedSince: filters.startedSince,
    StartedUntil: filters.startedUntil,
  });
  return apiFetch(apiUrl(`/api/feedback?${q}`), { signal });
}

export async function getFeedbackSummary(
  sinceHours = 168,
  analysisType?: string,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  signal?: AbortSignal
): Promise<FeedbackSummary> {
  const query = new URLSearchParams({ sinceHours: String(sinceHours), timeZone });
  if (analysisType) query.set("analysisType", analysisType);
  return apiFetch(apiUrl(`/api/feedback/summary?${query}`), { signal });
}

export async function getFeedbackTrendBucketDetails(
  bucketStart: string,
  windowHours: number,
  analysisType?: string,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  signal?: AbortSignal
): Promise<FeedbackTrendBucketDetails> {
  const query = new URLSearchParams({
    bucketStart,
    windowHours: String(windowHours),
    timeZone,
  });
  if (analysisType) query.set("analysisType", analysisType);
  return apiFetch(apiUrl(`/api/feedback/trend-details?${query}`), { signal });
}

// --- Workflows ---

export interface WorkflowParams {
  workflowType?: string;
  status?: WorkflowStatus;
  analysisRunId?: string;
  startedSince?: string;
  startedUntil?: string;
}

export async function getWorkflows(
  pageNumber = 1,
  pageSize = 25,
  filters: WorkflowParams = {},
  signal?: AbortSignal
): Promise<PagedResponse<Workflow>> {
  const q = pagedQuery(pageNumber, pageSize, {
    WorkflowType: filters.workflowType,
    Status: filters.status,
    AnalysisRunId: filters.analysisRunId,
    StartedSince: filters.startedSince,
    StartedUntil: filters.startedUntil,
  });
  return apiFetch(apiUrl(`/api/workflow?${q}`), { signal });
}

export async function getWorkflow(id: string, signal?: AbortSignal): Promise<Workflow> {
  return apiFetch(apiUrl(`/api/workflow/id/${encodeURIComponent(id)}`), { signal });
}

export async function retryWorkflow(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/workflow/id/${encodeURIComponent(id)}/retry`), {
    method: "POST",
  });
}

export async function deleteWorkflow(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/workflow/id/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
}

// --- Config: configured analysis names ---

export interface AnalysisConfigEntry {
  name: string;
  workflows: string[];
}

export async function getConfiguredAnalyses(signal?: AbortSignal): Promise<AnalysisConfigEntry[]> {
  return apiFetch(apiUrl("/api/config/analyses"), { signal });
}

export async function getReferencePolygonMetadata(signal?: AbortSignal): Promise<ReferencePolygonMetadata[]> {
  return apiFetch(apiUrl(`/api/ReferencePolygonMetadata`), { signal });
}

export async function getReferencePolygonMetadataById(
  id: string,
  signal?: AbortSignal
): Promise<ReferencePolygonMetadata> {
  return apiFetch(apiUrl(`/api/ReferencePolygonMetadata/id/${encodeURIComponent(id)}`), { signal });
}

export async function createReferencePolygonMetadata(
  request: ReferencePolygonMetadataInput
): Promise<ReferencePolygonMetadata> {
  return apiFetch(apiUrl("/api/ReferencePolygonMetadata"), {
    method: "POST",
    body: JSON.stringify(request),
  });
}

export async function updateReferencePolygonMetadata(
  id: string,
  request: ReferencePolygonMetadataInput
): Promise<ReferencePolygonMetadata> {
  return apiFetch(
    apiUrl(`/api/ReferencePolygonMetadata/id/${encodeURIComponent(id)}`),
    {
      method: "PUT",
      body: JSON.stringify(request),
    }
  );
}

export async function deleteReferencePolygonMetadata(id: string): Promise<void> {
  await apiFetch(apiUrl(`/api/ReferencePolygonMetadata/id/${encodeURIComponent(id)}`), {
    method: "DELETE",
  });
}

export interface ThermalImageData {
  temperatures: Float32Array;
  width: number;
  height: number;
  minTemperature: number;
  maxTemperature: number;
}

export async function getReferencePolygonImageData(
  id: string
): Promise<ThermalImageData> {
  const token = await getAccessToken();
  const response = await fetch(
    apiUrl(`/api/ReferencePolygonMetadata/id/${encodeURIComponent(id)}/image`),
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${response.status}: ${text}`);
  }
  const buffer = await response.arrayBuffer();
  return {
    temperatures: new Float32Array(buffer),
    width: parseInt(response.headers.get("X-Image-Width") ?? "0", 10),
    height: parseInt(response.headers.get("X-Image-Height") ?? "0", 10),
    minTemperature: parseFloat(
      response.headers.get("X-Temperature-Min") ?? "0"
    ),
    maxTemperature: parseFloat(
      response.headers.get("X-Temperature-Max") ?? "0"
    ),
  };
}


async function fetchOptionalBlob(
  url: string,
  options: { allowNotFound?: boolean; signal?: AbortSignal } = {}
): Promise<Blob | null> {
  const token = await getAccessToken();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: options.signal,
  });
  if (options.allowNotFound && response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${response.status}: ${text}`);
  }
  return response.blob();
}

export async function fetchAuthenticatedBlob(
  url: string,
  signal?: AbortSignal
): Promise<Blob> {
  const blob = await fetchOptionalBlob(url, { signal });
  if (!blob) {
    throw new Error("404: Blob not found");
  }
  return blob;
}

export async function fetchAuthenticatedBlobUrl(url: string): Promise<string> {
  const blob = await fetchAuthenticatedBlob(url);
  return URL.createObjectURL(blob);
}

export async function fetchOptionalAuthenticatedBlobUrl(
  url: string,
  signal?: AbortSignal
): Promise<string | null> {
  const blob = await fetchOptionalBlob(url, { allowNotFound: true, signal });
  return blob ? URL.createObjectURL(blob) : null;
}

export async function getReferencePolygonImageUrl(id: string): Promise<string> {
  return fetchAuthenticatedBlobUrl(
    apiUrl(`/api/ReferencePolygonMetadata/id/${encodeURIComponent(id)}/image`)
  );
}

// --- Thermal Inspection Records ---

export async function getThermalInspectionRecords(
  pageNumber = 1,
  pageSize = 20,
  signal?: AbortSignal
): Promise<PagedResponse<InspectionRecord>> {
  const q = pagedQuery(pageNumber, pageSize);
  return apiFetch(apiUrl(`/api/inspection-record/thermal?${q}`), { signal });
}

export async function getInspectionRecordThermalImage(
  id: string
): Promise<ThermalImageData> {
  const token = await getAccessToken();
  const response = await fetch(
    apiUrl(`/api/inspection-record/id/${encodeURIComponent(id)}/thermal-image`),
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${response.status}: ${text}`);
  }
  const buffer = await response.arrayBuffer();
  const width = parseInt(response.headers.get("X-Image-Width") ?? "", 10);
  const height = parseInt(response.headers.get("X-Image-Height") ?? "", 10);
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    throw new Error(
      "Thermal image response is missing valid dimension headers"
    );
  }

  return {
    temperatures: new Float32Array(buffer),
    width,
    height,
    minTemperature: parseFloat(response.headers.get("X-Temperature-Min") ?? "0"),
    maxTemperature: parseFloat(response.headers.get("X-Temperature-Max") ?? "0"),
  };
}

export interface CreateFromInspectionRecordInput {
  inspectionRecordId: string;
  tagId: string;
  installationCode: string;
  inspectionDescription: string;
  polygon: number[][];
  sourceAnalysisType: AnalysisType;
}

export async function createReferencePolygonFromInspectionRecord(
  input: CreateFromInspectionRecordInput
): Promise<ReferencePolygonMetadata> {
  // Backend expects polygon vertices as {x, y} objects, not [x, y] tuples.
  const body = {
    ...input,
    polygon: input.polygon.map(([x, y]) => ({ x, y })),
  };
  return apiFetch(apiUrl("/api/ReferencePolygonMetadata/from-inspection-record"), {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// --- Fencilla Inspection Records ---

export async function getFencillaInspectionRecords(
  pageNumber = 1,
  pageSize = 20,
  signal?: AbortSignal
): Promise<PagedResponse<InspectionRecord>> {
  const q = pagedQuery(pageNumber, pageSize);
  return apiFetch(apiUrl(`/api/inspection-record/fencilla?${q}`), { signal });
}

export async function getInspectionRecordFencillaImageUrl(id: string): Promise<string> {
  return fetchAuthenticatedBlobUrl(
    apiUrl(`/api/inspection-record/id/${encodeURIComponent(id)}/fencilla-image`)
  );
}

// --- Dashboard ---

export interface StatusCounts {
  pending: number;
  inProgress: number;
  succeeded: number;
  failed: number;
  skipped: number;
  total: number;
}

export interface RunningCounts {
  workflows: number;
  runs: number;
}

export interface WorkflowTypeStat {
  workflowType: string;
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  failureRate: number;
  averageDurationSeconds: number | null;
}

export interface AnalysisTypeStat {
  analysisType: string;
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  failureRate: number;
  averageDurationSeconds: number | null;
}

export interface StuckWorkflow {
  id: string;
  workflowType: string;
  analysisRunId: string;
  startedAt: string | null;
  minutesRunning: number;
}

export interface AnalysisGroupCounts {
  pending: number;
  complete: number;
  timedOut: number;
}

export interface TrendBucket {
  bucketStart: string;
  bucketEnd: string;
  succeeded: number;
  failed: number;
}

export interface TrendBucketDetails {
  bucketStart: string;
  bucketEnd: string;
  perAnalysisType: AnalysisTypeStat[];
}

export interface DashboardSummary {
  windowHours: number;
  since: string;
  generatedAt: string;
  workflowStatusCounts: StatusCounts;
  runStatusCounts: StatusCounts;
  successRate: number;
  currentlyRunning: RunningCounts;
  perWorkflowType: WorkflowTypeStat[];
  perAnalysisType: AnalysisTypeStat[];
  stuck: StuckWorkflow[];
  analysisGroupCounts: AnalysisGroupCounts;
  inspectionRecordsIngested: number;
  trend: TrendBucket[];
}

export type DashboardWindowPreset = { hours: number; label: string };

/** Preset window sizes (hours) shown on the Overview dashboard. */
export const DASHBOARD_WINDOWS = [
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
  { hours: 720, label: "30d" },
] as const;

/** Bounds for custom dashboard windows, mirrored by backend validation. */
export const MIN_DASHBOARD_WINDOW_DAYS = 1;
export const MAX_DASHBOARD_WINDOW_DAYS = 365;

export function isValidDashboardWindowHours(hours: number): boolean {
  return (
    Number.isInteger(hours) &&
    hours % 24 === 0 &&
    hours / 24 >= MIN_DASHBOARD_WINDOW_DAYS &&
    hours / 24 <= MAX_DASHBOARD_WINDOW_DAYS
  );
}

export function formatDashboardWindow(hours: number, presets: readonly DashboardWindowPreset[]): string {
  return presets.find((preset) => preset.hours === hours)?.label ?? `${hours / 24}d`;
}

export async function getDashboardSummary(
  sinceHours = 168,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  signal?: AbortSignal
): Promise<DashboardSummary> {
  const query = new URLSearchParams({ sinceHours: String(sinceHours), timeZone });
  return apiFetch(apiUrl(`/api/dashboard/summary?${query}`), { signal });
}

export async function getTrendBucketDetails(
  bucketStart: string,
  windowHours: number,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  signal?: AbortSignal
): Promise<TrendBucketDetails> {
  const query = new URLSearchParams({ bucketStart, windowHours: String(windowHours), timeZone });
  return apiFetch(apiUrl(`/api/dashboard/trend-details?${query}`), { signal });
}
