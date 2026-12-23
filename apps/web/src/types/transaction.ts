import type { OperationalEventRecord } from "./extraction";

export type TransactionStatus =
  | "RECONSTRUCTED"
  | "INCOMPLETE"
  | "AMBIGUOUS"
  | "NEEDS_REVIEW";

export type TransactionReviewStatus =
  | "NOT_REVIEWED"
  | "APPROVED"
  | "CORRECTED"
  | "REJECTED";

export type CorrelationStrength =
  | "STRONG"
  | "POSSIBLE"
  | "AMBIGUOUS"
  | "UNKNOWN";

export interface TransactionAuditEntry {
  action: string;
  field?: string | null;
  originalValue?: string | null;
  correctedValue?: string | null;
  note?: string | null;
  timestamp: string;
}

export interface TransactionRecord {
  _id: string;
  recordingId:
    | string
    | {
        _id: string;
        title: string;
        originalFilename: string;
        recordingDate: string;
        stationName?: string | null;
        stationCode?: string | null;
        gateNumber?: string | null;
      };
  transactionId: string;
  reconstructionAttempt: number;
  transactionStatus: TransactionStatus;
  primaryTrainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  stationName?: string | null;
  stationCode?: string | null;
  eventIds: OperationalEventRecord[];
  eventSequence: Array<{
    eventId: string;
    order: number;
    start: number;
    end: number;
    eventType: string;
    speakerRole: "SM" | "GK" | "UNKNOWN";
  }>;
  startTime: number;
  endTime: number;
  correlationConfidence?: number | null;
  correlationStrength: CorrelationStrength;
  correlationEvidence: string[];
  ambiguityReasons: string[];
  reviewStatus: TransactionReviewStatus;
  auditHistory: TransactionAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface UnassignedEventItem {
  event: OperationalEventRecord;
  reason: string;
}

export interface ReconstructionRunRecord {
  _id: string;
  recordingId: string;
  attemptNumber: number;
  status: "COMPLETED" | "FAILED";
  method: string;
  transactionCount: number;
  createdAt: string;
}

export interface RecordingTransactionsEnvelope {
  run: ReconstructionRunRecord | null;
  transactions: TransactionRecord[];
  unassigned: UnassignedEventItem[];
}

export interface UpdateTransactionPayload {
  primaryTrainNumber?: string | null;
  gateNumber?: string | null;
  direction?: "UP" | "DN" | null;
  transactionStatus?: TransactionStatus;
  reviewStatus?: TransactionReviewStatus;
  addEventId?: string;
  removeEventId?: string;
  note?: string;
}
