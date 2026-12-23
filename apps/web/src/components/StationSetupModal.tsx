import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { MapPin, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";

interface StationSetupModalProps {
  open: boolean;
  required?: boolean;
  onClose?: () => void;
}

export function StationSetupModal({
  open,
  required = false,
  onClose,
}: StationSetupModalProps) {
  const { user, updateStation } = useAuth();
  const [stationName, setStationName] = useState(user?.stationName ?? "");
  const [stationCode, setStationCode] = useState(user?.stationCode ?? "");
  const [railwayZone, setRailwayZone] = useState(user?.railwayZone ?? "");
  const [railwayDivision, setRailwayDivision] = useState(user?.railwayDivision ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStationName(user?.stationName ?? "");
      setStationCode(user?.stationCode ?? "");
      setRailwayZone(user?.railwayZone ?? "");
      setRailwayDivision(user?.railwayDivision ?? "");
      setError(null);
    }
  }, [open, user?.stationName, user?.stationCode, user?.railwayZone, user?.railwayDivision]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    const trimmedName = stationName.trim();
    const trimmedCode = stationCode.trim().toUpperCase();
    const trimmedZone = railwayZone.trim();
    const trimmedDivision = railwayDivision.trim();

    if (!trimmedName && !trimmedCode) {
      setError("Please enter at least a station name or station code.");
      return;
    }

    setSubmitting(true);
    try {
      await updateStation({
        stationName: trimmedName,
        stationCode: trimmedCode,
        railwayZone: trimmedZone,
        railwayDivision: trimmedDivision,
      });
      onClose?.();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = (err.response?.data as { message?: string } | undefined)
          ?.message;
        setError(message || "Could not save station details.");
      } else {
        setError("Could not save station details.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-900 text-emerald-400">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {required ? "Set Your Default Station" : "Change Default Station"}
              </h3>
              <p className="text-xs text-slate-500">
                Saved to your account so you don&apos;t have to enter it on every upload.
              </p>
            </div>
          </div>
          {!required && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close station setup"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 px-6 py-5">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-700">
              Station Name
            </span>
            <input
              type="text"
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              placeholder="e.g. Delhi Cantt"
              autoFocus
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700">
              Station Code
            </span>
            <input
              type="text"
              value={stationCode}
              onChange={(e) => setStationCode(e.target.value)}
              placeholder="e.g. DEC or BPL"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-slate-500 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Railway Zone
              </span>
              <input
                type="text"
                value={railwayZone}
                onChange={(e) => setRailwayZone(e.target.value)}
                placeholder="e.g. Northern Railway"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Division
              </span>
              <input
                type="text"
                value={railwayDivision}
                onChange={(e) => setRailwayDivision(e.target.value)}
                placeholder="e.g. Delhi"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
            </label>
          </div>

          <p className="text-xs text-slate-500">
            Demo gate configs seeded: <span className="font-medium text-slate-700">DEC</span> (Delhi Cantt) and{" "}
            <span className="font-medium text-slate-700">BPL</span> (Bhopal). You can still override this per recording when uploading.
          </p>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            {!required && onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? "Saving..." : "Save Station"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
