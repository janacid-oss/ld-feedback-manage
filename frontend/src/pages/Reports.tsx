import { useState } from "react";
import { useTrainings } from "../hooks/useTrainings";
import { useGenerateReport } from "../hooks/useReports";
import { ReportType } from "../api/types";

const REPORT_TYPES: { value: ReportType; label: string }[] = [
  { value: "PARTICIPANT_STATUS", label: "Participant Status" },
  { value: "PENDING", label: "Pending Participants" },
  { value: "COMPLETED", label: "Completed Participants" },
  { value: "REMINDER_HISTORY", label: "Reminder History" },
  { value: "AI_INSIGHTS", label: "AI Insights" },
];

export function Reports() {
  const { data: trainings } = useTrainings({});
  const [trainingId, setTrainingId] = useState("");
  const [types, setTypes] = useState<ReportType[]>(["PARTICIPANT_STATUS"]);
  const [saveToDrive, setSaveToDrive] = useState(false);
  const generate = useGenerateReport(trainingId);

  function toggleType(t: ReportType) {
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }

  return (
    <div className="max-w-xl">
      <h2 className="mb-4 text-xl font-semibold text-slate-900">Reports</h2>
      <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Training</span>
          <select className="input" value={trainingId} onChange={(e) => setTrainingId(e.target.value)}>
            <option value="">Select a training…</option>
            {trainings?.items.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500">Report type</span>
          {REPORT_TYPES.map((rt) => (
            <label key={rt.value} className="block text-sm">
              <input type="checkbox" checked={types.includes(rt.value)} onChange={() => toggleType(rt.value)} className="mr-2" />
              {rt.label}
            </label>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={saveToDrive} onChange={(e) => setSaveToDrive(e.target.checked)} />
          Also show a Drive link
        </label>

        <button
          disabled={!trainingId || types.length === 0 || generate.isPending}
          onClick={() => generate.mutate({ types, format: "csv", saveToDrive })}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {generate.isPending ? "Generating…" : "Generate CSV"}
        </button>

        {generate.data && (
          <div className="rounded-md bg-emerald-50 p-3 text-sm">
            <a href={generate.data.downloadUrl} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
              Download report
            </a>
            {generate.data.driveUrl && (
              <>
                {" · "}
                <a href={generate.data.driveUrl} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
                  View in Drive
                </a>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
