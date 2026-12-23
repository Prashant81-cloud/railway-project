import { StatusBadge } from "./StatusBadge";
import type { ProcessingStatus } from "../types/recording";

export function ProcessingStatusBadge({ status }: { status: ProcessingStatus }) {
  switch (status) {
    case "READY_FOR_PROCESSING":
      return <StatusBadge variant="compliant" label="Ready for Processing" />;
    case "COMPLETED":
      return <StatusBadge variant="compliant" label="Completed" />;
    case "PROCESSING":
    case "VALIDATING":
      return <StatusBadge variant="loading" label={status === "PROCESSING" ? "Processing" : "Validating"} />;
    case "FAILED":
      return <StatusBadge variant="deviation" label="Failed" />;
    case "REVIEW_REQUIRED":
      return <StatusBadge variant="review" label="Review Required" />;
    default:
      return <StatusBadge variant="review" label="Uploaded" />;
  }
}
