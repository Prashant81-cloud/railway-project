export type ProcessingStatus =
  | "UPLOADED"
  | "VALIDATING"
  | "READY_FOR_PROCESSING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "REVIEW_REQUIRED";

export interface Recording {
  _id: string;
  title: string;
  originalFilename: string;
  storageKey: string;
  mimeType: string;
  fileExtension: string;
  fileSize: number;
  recordingDate: string;
  stationName?: string | null;
  stationCode?: string | null;
  gateNumber?: string | null;
  extractedGateNumbers?: string[];
  railwayZone?: string | null;
  railwayDivision?: string | null;
  sourceIdentifier?: string | null;
  description?: string | null;
  recordingStartTime?: string | null;
  recordingEndTime?: string | null;
  durationSeconds?: number | null;
  metadataSource: "USER_UPLOAD";
  processingStatus: ProcessingStatus;
  processingError?: string | null;
  transcriptionStatus?: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  diarizationStatus?: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  extractionStatus?: "NOT_STARTED" | "PROCESSING" | "COMPLETED" | "FAILED";
  preparedAudioStorageKey?: string | null;
  preparedAudioFormat?: string | null;
  preparedAudioSampleRate?: number | null;
  preparedAudioChannels?: number | null;
  preparedAudioDurationSeconds?: number | null;
  preparedAudioSize?: number | null;
  lastPreparedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecordingsSummary {
  total: number;
  readyForProcessing: number;
  processing: number;
  failed: number;
  reviewRequired: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface RecordingsListResponse {
  items: Recording[];
  pagination: PaginationMeta;
  summary: RecordingsSummary;
}

export interface RecordingQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: ProcessingStatus | "";
  station?: string;
  gateNumber?: string;
  fromDate?: string;
  toDate?: string;
}

export interface UploadRecordingMetadata {
  title: string;
  recordingDate: string;
  stationName: string;
  stationCode: string;
  gateNumber: string;
  railwayZone: string;
  railwayDivision: string;
  sourceIdentifier: string;
  description: string;
  recordingStartTime: string;
  recordingEndTime: string;
}
