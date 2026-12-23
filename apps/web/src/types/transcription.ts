export type TranscriptionStatus =
  | "NOT_STARTED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  confidence?: number | null;
}

export interface Transcription {
  _id: string;
  recordingId: string;
  language?: string | null;
  languageProbability?: number | null;
  durationSeconds?: number | null;
  fullText: string;
  segments: TranscriptSegment[];
  modelName: string;
  modelConfiguration: {
    engine: string;
    model: string;
    device: string;
    computeType: string;
    task: string;
    vadFilter: boolean;
  };
  status: TranscriptionStatus;
  errorMessage?: string | null;
  attemptNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptionEnvelope {
  status: TranscriptionStatus;
  latest: Transcription | null;
  latestCompleted: Transcription | null;
  historyCount: number;
}
