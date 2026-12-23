export interface ApiResponse<T = undefined> {
  success: boolean;
  message: string;
  service?: string;
  data?: T;
  error?: string;
}

export interface AiServiceHealthResult {
  reachable: boolean;
  status: string;
  message: string;
  service?: string;
  error?: string;
}
