import { apiClient } from "./api";
import type { Transcription, TranscriptionEnvelope } from "../types/transcription";

export async function getRecordingTranscription(
  recordingId: string
): Promise<TranscriptionEnvelope> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: TranscriptionEnvelope;
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/transcription`);
  return data.data;
}

export async function startRecordingTranscription(
  recordingId: string,
  options?: { forceRetry?: boolean }
): Promise<{
  transcription: Transcription;
  message: string;
  alreadyTranscribed?: boolean;
}> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    alreadyTranscribed?: boolean;
    data: Transcription;
  }>(
    `/api/recordings/${encodeURIComponent(recordingId)}/transcribe`,
    { forceRetry: Boolean(options?.forceRetry) },
    { timeout: 310000 }
  );

  return {
    transcription: data.data,
    message: data.message,
    alreadyTranscribed: data.alreadyTranscribed,
  };
}
