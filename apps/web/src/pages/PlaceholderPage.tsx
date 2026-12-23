import { Clock } from "lucide-react";

interface PlaceholderPageProps {
  title: string;
  description: string;
  phaseNote: string;
}

export function PlaceholderPage({
  title,
  description,
  phaseNote,
}: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-8 shadow-xs">
        <div className="flex max-w-lg items-start gap-3">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-700">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Not Yet Implemented
            </h3>
            <p className="mt-1 text-sm text-slate-600">{phaseNote}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
