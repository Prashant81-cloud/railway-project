import axios from "axios";
import { apiClient } from "./api";
import type {
  AiHealthData,
  DbHealthData,
  HealthEndpointResponse,
  ServiceCheckState,
} from "../types/health";

function toErrorState(error: unknown, fallback: string): ServiceCheckState {
  if (axios.isAxiosError(error)) {
    const serverMessage = (error.response?.data as { message?: string } | undefined)
      ?.message;
    return {
      status: "unavailable",
      message: serverMessage || error.message || fallback,
      detail: error.response ? `HTTP ${error.response.status}` : "Connection error",
    };
  }
  return {
    status: "unavailable",
    message: error instanceof Error ? error.message : fallback,
  };
}

export async function checkApiHealth(): Promise<ServiceCheckState> {
  try {
    const { data } = await apiClient.get<HealthEndpointResponse>("/api/health");
    return {
      status: data.success ? "healthy" : "unavailable",
      message: data.message,
      detail: data.service,
    };
  } catch (error) {
    return toErrorState(error, "Backend API is unreachable");
  }
}

export async function checkDbHealth(): Promise<ServiceCheckState> {
  try {
    const { data } =
      await apiClient.get<HealthEndpointResponse<DbHealthData>>("/api/health/db");
    return {
      status: data.success ? "healthy" : "unavailable",
      message: data.message,
      detail: data.data?.state,
    };
  } catch (error) {
    return toErrorState(error, "MongoDB status check failed");
  }
}

export async function checkAiHealth(): Promise<ServiceCheckState> {
  try {
    const { data } =
      await apiClient.get<HealthEndpointResponse<AiHealthData>>("/api/health/ai");
    return {
      status: data.success ? "healthy" : "unavailable",
      message: data.message,
      detail: data.data?.status,
    };
  } catch (error) {
    return toErrorState(error, "AI service status check failed");
  }
}
