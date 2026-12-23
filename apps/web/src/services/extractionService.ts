import { apiClient } from "./api";
import type {
  CorrectEventPayload,
  ExtractionEnvelope,
  ExtractionRunRecord,
  OperationalEventRecord,
} from "../types/extraction";

export async function getRecordingExtraction(
  recordingId: string
): Promise<ExtractionEnvelope> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: ExtractionEnvelope;
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/extraction`);
  return data.data;
}

export async function listRecordingEvents(
  recordingId: string
): Promise<OperationalEventRecord[]> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: OperationalEventRecord[];
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/events`);
  return data.data;
}

export async function startRecordingExtraction(
  recordingId: string
): Promise<{
  run: ExtractionRunRecord;
  events: OperationalEventRecord[];
  message: string;
}> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: {
      run: ExtractionRunRecord;
      events: OperationalEventRecord[];
    };
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/extract`);
  return { ...data.data, message: data.message };
}

export async function correctOperationalEvent(
  eventId: string,
  payload: CorrectEventPayload
): Promise<OperationalEventRecord> {
  const { data } = await apiClient.patch<{
    success: boolean;
    message: string;
    data: OperationalEventRecord;
  }>(`/api/events/${encodeURIComponent(eventId)}`, payload);
  return data.data;
}
