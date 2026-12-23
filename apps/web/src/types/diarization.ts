export type SpeakerRole = "SM" | "GK" | "UNKNOWN";

export type DiarizationStatus =
  | "NOT_STARTED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface SpeakerRecord {
  _id: string;
  recordingId: string;
  speakerId: string;
  aiAssignedRole: SpeakerRole;
  aiRoleConfidence?: number | null;
  aiRoleMethod: string;
  aiRoleEvidence?: string | null;
  humanRole?: SpeakerRole | null;
  humanRoleNote?: string | null;
  humanRoleUpdatedAt?: string | null;
  assignedRole: SpeakerRole;
  createdAt: string;
  updatedAt: string;
}

export interface DiarizationSegment {
  speakerId: string;
  start: number;
  end: number;
  confidence?: number | null;
  overlapsWith: string[];
}

export interface AlignedTranscriptSegment {
  start: number;
  end: number;
  text: string;
  speakerId?: string | null;
  assignmentStatus: "MATCHED" | "UNCERTAIN" | "UNASSIGNED";
  overlapRatio: number;
  candidateSpeakers: string[];
}

export interface DiarizationRecord {
  _id: string;
  recordingId: string;
  transcriptionId?: string | null;
  segments: DiarizationSegment[];
  alignedTranscript: AlignedTranscriptSegment[];
  modelName: string;
  modelConfiguration: {
    engine: string;
    model: string;
    device: string;
  };
  status: DiarizationStatus;
  errorMessage?: string | null;
  attemptNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface DiarizationEnvelope {
  status: DiarizationStatus;
  latest: DiarizationRecord | null;
  latestCompleted: DiarizationRecord | null;
  speakers: SpeakerRecord[];
  historyCount: number;
}
