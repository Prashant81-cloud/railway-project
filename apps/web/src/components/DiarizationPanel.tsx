import { useState } from "react";
import { AlertTriangle, CheckCircle2, Users } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import type {
  DiarizationEnvelope,
  SpeakerRecord,
  SpeakerRole,
} from "../types/diarization";
import { formatDateTime } from "../utils/format";

const SPEAKER_COLOR_CLASSES = [
  "bg-sky-50 text-sky-800 border-sky-200",
  "bg-violet-50 text-violet-800 border-violet-200",
  "bg-teal-50 text-teal-800 border-teal-200",
  "bg-orange-50 text-orange-800 border-orange-200",
  "bg-rose-50 text-rose-800 border-rose-200",
];

function speakerColor(speakerId: string): string {
  const num = Number.parseInt(speakerId.replace(/\D/g, ""), 10);
  const idx = Number.isNaN(num) ? 0 : Math.max(0, num - 1);
  return SPEAKER_COLOR_CLASSES[idx % SPEAKER_COLOR_CLASSES.length];
}

function formatTs(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

interface DiarizationPanelProps {
  isPrepared: boolean;
  diarizing: boolean;
  diarizationData: DiarizationEnvelope | null;
  diarizeMessage: string | null;
  diarizeError: string | null;
  activeRange: { start: number; end: number } | null;
  onSeek: (start: number, end: number) => void;
  onUpdateRole: (speakerId: string, role: SpeakerRole) => Promise<void>;
}

export function DiarizationPanel({
  isPrepared,
  diarizing,
  diarizationData,
  diarizeMessage,
  diarizeError,
  activeRange,
  onSeek,
  onUpdateRole,
}: DiarizationPanelProps) {
  const [savingSpeaker, setSavingSpeaker] = useState<string | null>(null);
  const [roleFeedback, setRoleFeedback] = useState<string | null>(null);

  const latest = diarizationData?.latest ?? null;
  const completed = diarizationData?.latestCompleted ?? null;
  const speakers: SpeakerRecord[] = diarizationData?.speakers ?? [];
  const status = diarizing
    ? "PROCESSING"
    : diarizationData?.status ?? "NOT_STARTED";

  const speakerById = new Map(speakers.map((s) => [s.speakerId, s]));

  const handleRoleChange = async (speakerId: string, role: SpeakerRole) => {
    setSavingSpeaker(speakerId);
    setRoleFeedback(null);
    try {
      await onUpdateRole(speakerId, role);
      setRoleFeedback(`Updated ${speakerId} role to ${role} (human override saved separately).`);
    } finally {
      setSavingSpeaker(null);
    }
  };

  const overlapsActive = (start: number, end: number) => {
    if (!activeRange) return false;
    return start < activeRange.end && activeRange.start < end;
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Speaker Diarization &amp; SM/GK Role Identification
          </h3>
          {status === "COMPLETED" && (
            <StatusBadge variant="compliant" label="Completed" />
          )}
          {status === "PROCESSING" && (
            <StatusBadge variant="loading" label="Identifying Speakers" />
          )}
          {status === "FAILED" && (
            <StatusBadge variant="deviation" label="Failed" />
          )}
          {status === "NOT_STARTED" && (
            <StatusBadge variant="review" label="Not Started" />
          )}
        </div>

        {completed && (
          <span className="text-xs text-slate-500">
            {speakers.length} speaker{speakers.length === 1 ? "" : "s"} detected ·{" "}
            {completed.modelConfiguration.engine} ({completed.modelConfiguration.device})
          </span>
        )}
      </div>

      {diarizeMessage && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{diarizeMessage}</span>
        </div>
      )}

      {roleFeedback && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{roleFeedback}</span>
        </div>
      )}

      {(diarizeError || (latest?.status === "FAILED" && latest.errorMessage)) && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {diarizeError || latest?.errorMessage}
        </div>
      )}

      {!isPrepared ? (
        <p className="text-sm text-slate-500">
          Run <strong>Prepare Audio</strong> first before identifying speakers.
        </p>
      ) : diarizing ? (
        <p className="text-sm text-slate-500">
          Running speaker diarization on the prepared 16 kHz mono WAV file...
        </p>
      ) : completed ? (
        <div className="space-y-5">
          {/* Speakers & Role Controls */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Detected Speakers &amp; Role Assignment
            </h4>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {speakers.map((sp) => (
                <div
                  key={sp.speakerId}
                  className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-medium ${speakerColor(
                        sp.speakerId
                      )}`}
                    >
                      {sp.speakerId}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500">Role:</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          sp.assignedRole === "UNKNOWN"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {sp.assignedRole}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 space-y-0.5">
                    <div>
                      <strong>AI Assignment:</strong> {sp.aiAssignedRole} (
                      {sp.aiRoleMethod})
                    </div>
                    {sp.aiRoleEvidence && (
                      <div className="text-slate-500">{sp.aiRoleEvidence}</div>
                    )}
                    {sp.humanRole && (
                      <div className="text-emerald-700">
                        <strong>Human Override:</strong> {sp.humanRole} ·{" "}
                        {formatDateTime(sp.humanRoleUpdatedAt)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(["SM", "GK", "UNKNOWN"] as SpeakerRole[]).map((role) => (
                      <button
                        key={role}
                        type="button"
                        disabled={
                          savingSpeaker === sp.speakerId ||
                          sp.assignedRole === role
                        }
                        onClick={() => void handleRoleChange(sp.speakerId, role)}
                        className={`rounded border px-2.5 py-1 text-xs font-medium transition ${
                          sp.assignedRole === role
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        {role === "UNKNOWN" ? "Mark UNKNOWN" : `Assign ${role}`}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Speaker Turns Timeline */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Speaker Timeline ({completed.segments.length} turns)
            </h4>
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 max-h-64 overflow-y-auto">
              {completed.segments.map((seg, idx) => {
                const active = overlapsActive(seg.start, seg.end);
                const role = speakerById.get(seg.speakerId)?.assignedRole ?? "UNKNOWN";
                return (
                  <li key={`${seg.speakerId}-${seg.start}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onSeek(seg.start, seg.end)}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-xs transition ${
                        active ? "bg-sky-50" : "hover:bg-slate-50"
                      }`}
                    >
                      <span className="shrink-0 font-mono text-slate-600">
                        {formatTs(seg.start)} – {formatTs(seg.end)}
                      </span>
                      <span
                        className={`shrink-0 rounded border px-2 py-0.5 font-mono font-medium ${speakerColor(
                          seg.speakerId
                        )}`}
                      >
                        {seg.speakerId} ({role})
                      </span>
                      {seg.overlapsWith.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-amber-700">
                          <AlertTriangle className="h-3 w-3" />
                          Overlap: {seg.overlapsWith.join(", ")}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Aligned Transcript */}
          {completed.alignedTranscript.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Speaker-Attributed Transcript (Aligned via Timestamp Overlap)
              </h4>
              <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                {completed.alignedTranscript.map((seg, idx) => {
                  const active = overlapsActive(seg.start, seg.end);
                  const role = seg.speakerId
                    ? speakerById.get(seg.speakerId)?.assignedRole ?? "UNKNOWN"
                    : "UNKNOWN";
                  return (
                    <li key={`aligned-${seg.start}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => onSeek(seg.start, seg.end)}
                        className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition sm:flex-row sm:items-start sm:gap-3 ${
                          active ? "bg-sky-50 ring-1 ring-inset ring-sky-200" : "hover:bg-slate-50"
                        }`}
                      >
                        <span className="shrink-0 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                          {formatTs(seg.start)} – {formatTs(seg.end)}
                        </span>

                        {seg.assignmentStatus === "MATCHED" && seg.speakerId ? (
                          <span
                            className={`shrink-0 rounded border px-2 py-0.5 font-mono text-xs font-medium ${speakerColor(
                              seg.speakerId
                            )}`}
                          >
                            {seg.speakerId} · {role}
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            {seg.assignmentStatus}
                          </span>
                        )}

                        <span className="flex-1 text-sm text-slate-800">
                          {seg.text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          No speaker diarization results yet. Click{" "}
          <strong>Identify Speakers</strong> to separate speaker turns and
          associate them with the transcript. Roles without reliable evidence
          remain <code>UNKNOWN</code> until reviewed.
        </p>
      )}
    </section>
  );
}
