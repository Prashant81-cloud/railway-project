import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  XCircle,
} from "lucide-react";

interface StatusBadgeProps {
  variant: "compliant" | "deviation" | "review" | "loading";
  label: string;
}

const STYLES: Record<StatusBadgeProps["variant"], string> = {
  compliant: "bg-emerald-50 text-emerald-700 border-emerald-200",
  deviation: "bg-red-50 text-red-700 border-red-200",
  review: "bg-amber-50 text-amber-700 border-amber-200",
  loading: "bg-slate-100 text-slate-600 border-slate-200",
};

export function StatusBadge({ variant, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[variant]}`}
    >
      {variant === "compliant" && <CheckCircle2 className="h-3.5 w-3.5" />}
      {variant === "deviation" && <XCircle className="h-3.5 w-3.5" />}
      {variant === "review" && <AlertTriangle className="h-3.5 w-3.5" />}
      {variant === "loading" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {label}
    </span>
  );
}
