import { apiClient } from "./api";
import type {
  RecordingTransactionsEnvelope,
  TransactionRecord,
  UpdateTransactionPayload,
} from "../types/transaction";

export async function reconstructRecordingTransactions(recordingId: string): Promise<{
  message: string;
  transactionCount: number;
  unassignedCount: number;
}> {
  const { data } = await apiClient.post<{
    success: boolean;
    message: string;
    data: { transactionCount: number; unassignedCount: number };
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/reconstruct-transactions`);
  return { ...data.data, message: data.message };
}

export async function getRecordingTransactions(
  recordingId: string
): Promise<RecordingTransactionsEnvelope> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: RecordingTransactionsEnvelope;
  }>(`/api/recordings/${encodeURIComponent(recordingId)}/transactions`);
  return data.data;
}

export async function listAllTransactions(): Promise<TransactionRecord[]> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: TransactionRecord[];
  }>("/api/transactions");
  return data.data;
}

export async function updateTransaction(
  transactionId: string,
  payload: UpdateTransactionPayload
): Promise<TransactionRecord> {
  const { data } = await apiClient.patch<{
    success: boolean;
    message: string;
    data: TransactionRecord;
  }>(`/api/transactions/${encodeURIComponent(transactionId)}`, payload);
  return data.data;
}
