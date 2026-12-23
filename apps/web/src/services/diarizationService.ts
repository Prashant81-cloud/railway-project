import { apiClient } from "./api";
import type {
  DiarizationEnvelope,
  DiarizationRecord,
  SpeakerRecord,
  SpeakerRole,
} from "../types/diarization";

export async function getRecordingDiarization(
  recordingId: string
): Promise<DiarizationEnvelope> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: DiarizationEnvelope;
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/diarization`);
  return data.data;
}

export async function startRecordingDiarization(recordingId: string): Promise<{
  diarization: DiarizationRecord;
  speakers: SpeakerRecord[];
  message: string;
}> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: {
      diarization: DiarizationRecord;
      speakers: SpeakerRecord[];
    };
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/diarize`, undefined, {
    timeout: 310000,
  });
  return { ...data.data, message: data.message };
}

export async function updateSpeakerRole(
  recordingId: string,
  speakerId: string,
  role: SpeakerRole,
  note?: string
): Promise<SpeakerRecord> {
  const { data } = await apiClient.patch<{
    success: boolean;
    message: string;
    data: SpeakerRecord;
  }>(
    `/api/recordings/${encodeURIComponent(recordingId)}/speakers/${encodeURIComponent(speakerId)}/role`,
    { role, note }
  );
  return data.data;
}
