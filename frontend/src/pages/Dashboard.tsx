import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusPill } from "../components/StatusPill";
import { ProgressBar } from "../components/ProgressBar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  TrainingFilters,
  useDeleteTraining,
  usePauseTraining,
  useResumeTraining,
  useStopTraining,
  useTrainings,
} from "../hooks/useTrainings";
import { TrainingStatus } from "../api/types";

const STATUS_TABS: (TrainingStatus | "ALL")[] = ["ALL", "DRAFT", "RUNNING", "PAUSED", "COMPLETED"];

export function Dashboard() {
  const [search, setSearch] = useState("");
  const [statusTab, setStatusTab] = useState<TrainingStatus | "ALL">("ALL");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const filters: TrainingFilters = { search: search || undefined, status: statusTab === "ALL" ? undefined : statusTab };
  const { data, isLoading } = useTrainings(filters);
  const pause = usePauseTraining();
  const resume = useResumeTraining();
  const stop = useStopTraining();
  const del = useDeleteTraining();

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-semibold text-slate-900">Dashboard</h2>
        <Link to="/trainings/new" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
          + Create Training
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search trainings…"
          className="flex-1 min-w-[200px] rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <div className="flex gap-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusTab(tab)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                statusTab === tab ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {!isLoading && data?.items.length === 0 && <p className="text-sm text-slate-500">No trainings yet.</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.items.map((t) => (
          <div key={t.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-start justify-between gap-2">
              <h3 className="font-semibold text-slate-900">{t.name}</h3>
              <StatusPill status={t.status} />
            </div>
            <ProgressBar percentage={t.completionPercentage} />
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
              <span>{t.participantCount} participants</span>
              <span>{t.completedCount} completed</span>
              <span>{t.pendingCount} pending</span>
              <span>{t.reminderCount} reminders</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {t.status === "RUNNING" && (
                <button onClick={() => pause.mutate(t.id)} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">
                  Pause
                </button>
              )}
              {t.status === "PAUSED" && (
                <button onClick={() => resume.mutate(t.id)} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">
                  Resume
                </button>
              )}
              {(t.status === "RUNNING" || t.status === "PAUSED") && (
                <button onClick={() => stop.mutate(t.id)} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">
                  Stop
                </button>
              )}
              <button onClick={() => setPendingDelete(t.id)} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">
                Delete
              </button>
              <Link to={`/trainings/${t.id}`} className="ml-auto rounded-md bg-brand-600 px-2.5 py-1 text-xs text-white hover:bg-brand-700">
                View
              </Link>
            </div>
          </div>
        ))}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title="Delete training?"
          message="This hides it from the dashboard but keeps its history. This can't be undone from the UI."
          confirmLabel="Delete"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            del.mutate(pendingDelete);
            setPendingDelete(null);
          }}
        />
      )}
    </div>
  );
}
