export interface HealthEndpointResponse<T = Record<string, unknown>> {
  success: boolean;
  message: string;
  service: string;
  data?: T;
}

export interface DbHealthData {
  connected: boolean;
  state: string;
  configured: boolean;
}

export interface AiHealthData {
  reachable: boolean;
  status: string;
  message: string;
  service?: string;
  error?: string;
}

export interface ServiceCheckState {
  status: "loading" | "healthy" | "unavailable";
  message: string;
  detail?: string;
}
