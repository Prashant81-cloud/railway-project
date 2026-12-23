import fsp from "fs/promises";
import { env } from "../config/env";
import type { AiServiceHealthResult } from "../types/api";

export interface PreparedAudioResult {
  wavBuffer: Buffer;
  original: {
    duration_seconds: number | null;
    sample_rate: number | null;
    channels: number | null;
    codec_name: string | null;
    format_name: string | null;
  };
  prepared: {
    duration_seconds: number | null;
    sample_rate: number | null;
    channels: number | null;
    codec_name: string | null;
    format_name: string | null;
  };
  prepared_format: string;
  prepared_codec: string;
  prepared_size_bytes: number;
}

export interface AsrTranscriptionResult {
  success: boolean;
  language: string | null;
  language_probability: number | null;
  duration_seconds: number | null;
  full_text: string;
  segments: Array<{
    start: number;
    end: number;
    text: string;
    confidence: number | null;
  }>;
  model: string;
  model_configuration: {
    engine: string;
    model: string;
    device: string;
    compute_type: string;
    task: string;
    vad_filter: boolean;
  };
  status: string;
}

export async function checkAiServiceHealth(): Promise<AiServiceHealthResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.aiRequestTimeoutMs);

  try {
    const response = await fetch(`${env.aiServiceUrl}/health`, {
      method: "GET",
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        reachable: true,
        status: "unhealthy",
        message: `AI service returned HTTP ${response.status}`,
      };
    }

    const payload = (await response.json()) as {
      success?: boolean;
      message?: string;
      service?: string;
    };

    const isHealthy = payload.success === true;
    return {
      reachable: true,
      status: isHealthy ? "connected" : "unhealthy",
      message: payload.message ?? "AI service responded",
      service: payload.service,
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    return {
      reachable: false,
      status: "unreachable",
      message: isTimeout
        ? `AI service health check timed out after ${env.aiRequestTimeoutMs}ms`
        : "AI service is not reachable",
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function prepareAudioWithAiService(
  filePath: string,
  filename: string,
  mimeType: string
): Promise<PreparedAudioResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.aiPrepareTimeoutMs);

  try {
    const fileBytes = await fsp.readFile(filePath);
    const formData = new FormData();
    const blob = new Blob([fileBytes], { type: mimeType });
    formData.append("file", blob, filename);

    const response = await fetch(`${env.aiServiceUrl}/audio/prepare`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorMessage = `AI audio preparation failed with HTTP ${response.status}`;
      try {
        const errorBody = (await response.json()) as { message?: string };
        if (errorBody.message) {
          errorMessage = errorBody.message;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(errorMessage);
    }

    const rawMetadata = response.headers.get("x-audio-metadata");
    if (!rawMetadata) {
      throw new Error("AI service did not return audio metadata.");
    }

    const metadata = JSON.parse(rawMetadata) as Omit<
      PreparedAudioResult,
      "wavBuffer"
    >;
    const arrayBuffer = await response.arrayBuffer();
    const wavBuffer = Buffer.from(arrayBuffer);

    if (wavBuffer.length === 0) {
      throw new Error("AI service returned an empty prepared audio file.");
    }

    return {
      ...metadata,
      wavBuffer,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        `AI audio preparation timed out after ${Math.round(env.aiPrepareTimeoutMs / 1000)}s.`
      );
    }
    if (error instanceof TypeError) {
      throw new Error("AI processing service is unreachable. Ensure it is running.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudioWithAiService(
  preparedFilePath: string,
  filename: string,
  language?: "en" | "hi"
): Promise<AsrTranscriptionResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.aiTranscribeTimeoutMs);

  try {
    const fileBytes = await fsp.readFile(preparedFilePath);
    const formData = new FormData();
    const blob = new Blob([fileBytes], { type: "audio/wav" });
    formData.append("file", blob, filename);
    if (language === "en" || language === "hi") {
      formData.append("language", language);
    }

    const response = await fetch(`${env.aiServiceUrl}/transcribe`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorMessage = `AI transcription failed with HTTP ${response.status}`;
      try {
        const errorBody = (await response.json()) as { message?: string };
        if (errorBody.message) {
          errorMessage = errorBody.message;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(errorMessage);
    }

    return (await response.json()) as AsrTranscriptionResult;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        `Transcription timed out after ${Math.round(env.aiTranscribeTimeoutMs / 1000)}s.`
      );
    }
    if (error instanceof TypeError) {
      throw new Error("AI processing service is unreachable. Ensure it is running.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export interface DiarizationApiResult {
  success: boolean;
  speakers: Array<{
    speaker_id: string;
    role: "SM" | "GK" | "UNKNOWN";
    role_confidence: number | null;
    role_assignment_method: string;
    role_evidence: string | null;
  }>;
  segments: Array<{
    speaker_id: string;
    start: number;
    end: number;
    confidence: number | null;
    overlaps_with: string[];
  }>;
  model: string;
  model_configuration: {
    engine: string;
    model: string;
    device: string;
  };
  status: string;
}

export async function diarizeAudioWithAiService(
  preparedFilePath: string,
  filename: string
): Promise<DiarizationApiResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.aiDiarizeTimeoutMs);

  try {
    const fileBytes = await fsp.readFile(preparedFilePath);
    const formData = new FormData();
    const blob = new Blob([fileBytes], { type: "audio/wav" });
    formData.append("file", blob, filename);

    const response = await fetch(`${env.aiServiceUrl}/diarize`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorMessage = `AI speaker diarization failed with HTTP ${response.status}`;
      try {
        const errorBody = (await response.json()) as { message?: string };
        if (errorBody.message) {
          errorMessage = errorBody.message;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(errorMessage);
    }

    return (await response.json()) as DiarizationApiResult;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        `Speaker diarization timed out after ${Math.round(env.aiDiarizeTimeoutMs / 1000)}s.`
      );
    }
    if (error instanceof TypeError) {
      throw new Error("AI processing service is unreachable. Ensure it is running.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export interface RoleIdentificationApiResult {
  success: boolean;
  speakers: DiarizationApiResult["speakers"];
}

export async function identifyRolesWithAiService(
  speakerIds: string[],
  speakerTexts: Record<string, string[]>
): Promise<RoleIdentificationApiResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.aiRequestTimeoutMs);

  try {
    const response = await fetch(`${env.aiServiceUrl}/identify-roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        speaker_ids: speakerIds,
        speaker_texts: speakerTexts,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Role identification failed with HTTP ${response.status}`);
    }

    return (await response.json()) as RoleIdentificationApiResult;
  } finally {
    clearTimeout(timeout);
  }
}

export interface ExtractionApiRequest {
  recording_id: string;
  language: string | null;
  speaker_attribution_available: boolean;
  segments: Array<{
    index: number;
    start: number;
    end: number;
    text: string;
    speaker_id: string | null;
    speaker_role: "SM" | "GK" | "UNKNOWN" | null;
  }>;
}

export interface ExtractionApiResponse {
  success: boolean;
  model_name: string;
  extraction_method: string;
  speaker_attribution_available: boolean;
  entities: Array<{
    field_type: string;
    value: string | null;
    confidence: number | null;
    extraction_status: "EXTRACTED" | "UNCERTAIN" | "NOT_FOUND" | "AMBIGUOUS";
    evidence: {
      text: string;
      start: number;
      end: number;
      segment_indices: number[];
    };
    speaker_id: string | null;
    speaker_role: "SM" | "GK" | "UNKNOWN";
  }>;
  events: Array<{
    event_type: string;
    speaker_id: string | null;
    speaker_role: "SM" | "GK" | "UNKNOWN";
    speaker_attribution_available: boolean;
    entities: {
      train_number: string | null;
      gate_number: string | null;
      direction: "UP" | "DN" | null;
      master_pn: string | null;
      gate_pn: string | null;
      station_name: string | null;
      station_code: string | null;
    };
    timestamp: {
      start: number;
      end: number;
    };
    evidence_text: string;
    evidence_segment_indices: number[];
    confidence: number | null;
    extraction_status: "EXTRACTED" | "UNCERTAIN" | "NOT_FOUND" | "AMBIGUOUS";
    notes: string | null;
  }>;
  status: string;
}

export async function extractEventsWithAiService(
  payload: ExtractionApiRequest
): Promise<ExtractionApiResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(`${env.aiServiceUrl}/extract`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorMessage = `AI extraction failed with HTTP ${response.status}`;
      try {
        const errorBody = (await response.json()) as { message?: string };
        if (errorBody.message) errorMessage = errorBody.message;
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(errorMessage);
    }

    return (await response.json()) as ExtractionApiResponse;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Operational event extraction timed out.");
    }
    if (error instanceof TypeError) {
      throw new Error("AI processing service is unreachable. Ensure it is running.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
