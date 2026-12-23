import { apiClient } from "./api";
import type {
  ComplianceResultRecord,
  RailwayRuleRecord,
} from "../types/compliance";
import type { ScenarioId } from "../types/scenario";

export async function getTransactionCompliance(transactionId: string): Promise<{
  latest: ComplianceResultRecord | null;
  historyCount: number;
}> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: { latest: ComplianceResultRecord | null; historyCount: number };
  }>(`/api/transactions/${encodeURIComponent(transactionId)}/compliance`);
  return data.data;
}

export async function evaluateTransactionCompliance(
  transactionId: string
): Promise<ComplianceResultRecord> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: ComplianceResultRecord;
  }>(
    `/api/transactions/${encodeURIComponent(transactionId)}/evaluate-compliance`
  );
  return data.data;
}

export async function listRailwayRules(): Promise<RailwayRuleRecord[]> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: RailwayRuleRecord[];
  }>("/api/railway-rules");
  return data.data;
}

export async function createRailwayRule(payload: {
  ruleId: string;
  ruleName: string;
  description?: string;
  scenarioId: ScenarioId;
  sourceDocument: string;
  sourceVersion?: string;
  sourceSection?: string;
  verificationStatus?: "PROVISIONAL" | "INACTIVE";
  enabled?: boolean;
  requiredEvents?: Array<{ eventType: string }>;
}): Promise<RailwayRuleRecord> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: RailwayRuleRecord;
  }>("/api/railway-rules", payload);
  return data.data;
}
