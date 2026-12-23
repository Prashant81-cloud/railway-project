import { apiClient } from "./api";
import type {
  ClassificationReviewStatus,
  ClassificationStatus,
  GateNormalState,
  ScenarioClassificationRecord,
  ScenarioDefinition,
  ScenarioId,
} from "../types/scenario";

export async function listScenarioDefinitions(): Promise<ScenarioDefinition[]> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: ScenarioDefinition[];
  }>("/api/scenarios");
  return data.data;
}

export async function getTransactionClassification(
  transactionId: string
): Promise<{
  latest: ScenarioClassificationRecord | null;
  historyCount: number;
}> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: {
      latest: ScenarioClassificationRecord | null;
      historyCount: number;
    };
  }>(`/api/transactions/${encodeURIComponent(transactionId)}/classification`);
  return data.data;
}

export async function classifyTransaction(
  transactionId: string,
  gateNormalState?: GateNormalState | null
): Promise<ScenarioClassificationRecord> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: ScenarioClassificationRecord;
  }>(`/api/transactions/${encodeURIComponent(transactionId)}/classify`, {
    gateNormalState: gateNormalState ?? null,
  });
  return data.data;
}

export async function reviewTransactionClassification(
  transactionId: string,
  payload: {
    reviewedStatus?: ClassificationReviewStatus;
    scenarioId?: ScenarioId | null;
    classificationStatus?: ClassificationStatus;
    note?: string;
  }
): Promise<ScenarioClassificationRecord> {
  const { data } = await apiClient.patch<{
    success: boolean;
    message: string;
    data: ScenarioClassificationRecord;
  }>(
    `/api/transactions/${encodeURIComponent(transactionId)}/classification/review`,
    payload
  );
  return data.data;
}
