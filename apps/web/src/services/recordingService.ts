import { apiClient, TOKEN_STORAGE_KEY } from "./api";
import type {
  Recording,
  RecordingQueryParams,
  RecordingsListResponse,
  UploadRecordingMetadata,
} from "../types/recording";

export function getRecordingAudioUrl(id: string): string {
  const baseUrl = (apiClient.defaults.baseURL || "http://localhost:5000").replace(
    /\/+$/,
    ""
  );
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const qs = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${baseUrl}/api/recordings/${encodeURIComponent(id)}/audio${qs}`;
}

export async function listRecordings(
  params: RecordingQueryParams
): Promise<RecordingsListResponse> {
  const cleanParams: Record<string, string | number> = {};
  if (params.page) cleanParams.page = params.page;
  if (params.limit) cleanParams.limit = params.limit;
  if (params.search?.trim()) cleanParams.search = params.search.trim();
  if (params.status) cleanParams.status = params.status;
  if (params.station?.trim()) cleanParams.station = params.station.trim();
  if (params.gateNumber?.trim()) cleanParams.gateNumber = params.gateNumber.trim();
  if (params.fromDate) cleanParams.fromDate = params.fromDate;
  if (params.toDate) cleanParams.toDate = params.toDate;

  const { data } = await apiClient.get<{
    success: boolean;
    data: RecordingsListResponse;
  }>("/api/recordings", { params: cleanParams });

  return data.data;
}

export async function getRecordingById(id: string): Promise<Recording> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: Recording;
  }>(`/api/recordings/${encodeURIComponent(id)}`);
  return data.data;
}

export async function uploadRecording(
  file: File,
  metadata: UploadRecordingMetadata,
  onProgress?: (percent: number) => void,
  language?: "en" | "hi"
): Promise<Recording> {
  const formData = new FormData();
  formData.append("audio", file);
  if (language === "en" || language === "hi") {
    formData.append("language", language);
  }

  Object.entries(metadata).forEach(([key, value]) => {
    if (value.trim()) {
      formData.append(key, value.trim());
    }
  });

  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: Recording;
  }>("/api/recordings", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 180000,
    onUploadProgress(event) {
      if (event.total && onProgress) {
        onProgress(Math.round((event.loaded * 100) / event.total));
      }
    },
  });

  return data.data;
}

export async function prepareRecordingAudio(id: string): Promise<Recording> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: Recording;
  }>(`/api/recordings/${encodeURIComponent(id)}/prepare`, undefined, {
    timeout: 130000,
  });
  return data.data;
}

export async function deleteRecording(id: string): Promise<void> {
  await apiClient.delete(`/api/recordings/${encodeURIComponent(id)}`);
}
