import { useState } from "react";
import { useParams } from "react-router-dom";
import { StatusPill } from "../components/StatusPill";
import { ProgressBar } from "../components/ProgressBar";
import { usePauseTraining, useResumeTraining, useStopTraining, useTraining } from "../hooks/useTrainings";
import { useParticipants, useSendReminderNow, useUpdateParticipant } from "../hooks/useParticipants";
import { useReminders } from "../hooks/useReminders";
import { useReplies, useResolveReply } from "../hooks/useReplies";
import { useAnalytics, useRefreshAnalytics } from "../hooks/useAnalytics";
import { ParticipantStatus } from "../api/types";

const TABS = ["Participants", "Reminders", "AI Analytics"] as const;
const STATUS_OPTIONS: ParticipantStatus[] = ["PENDING", "COMPLETED", "DELAYED", "OPTED_OUT", "EXCLUDED", "INVALID_EMAIL"];

export function TrainingDetail() {
  const { trainingId = "" } = useParams();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Participants");
  const { data: training } = useTraining(trainingId);
  const pause = usePauseTraining();
  const resume = useResumeTraining();
  const stop = useStopTraining();

  if (!training) return <p className="text-sm text-slate-500">Loading…</p>;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
            {training.name} <StatusPill status={training.status} />
          </h2>
          <p className="text-sm text-slate-500">
            {training.participantCount} participants · {training.completionPercentage}% complete
          </p>
        </div>
        <div className="flex gap-2">
          {training.status === "RUNNING" && (
            <button onClick={() => pause.mutate(training.id)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Pause
            </button>
          )}
          {training.status === "PAUSED" && (
            <button onClick={() => resume.mutate(training.id)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Resume
            </button>
          )}
          {(training.status === "RUNNING" || training.status === "PAUSED") && (
            <button onClick={() => stop.mutate(training.id)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Stop
            </button>
          )}
        </div>
      </div>
      <div className="mb-4 max-w-sm">
        <ProgressBar percentage={training.completionPercentage} />
      </div>

      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-sm font-medium ${tab === t ? "border-b-2 border-brand-600 text-brand-600" : "text-slate-500"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Participants" && <ParticipantsTab trainingId={trainingId} />}
      {tab === "Reminders" && <RemindersTab trainingId={trainingId} />}
      {tab === "AI Analytics" && <AnalyticsTab trainingId={trainingId} />}
    </div>
  );
}

function ParticipantsTab({ trainingId }: { trainingId: string }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ParticipantStatus | undefined>(undefined);
  const { data } = useParticipants(trainingId, { search: search || undefined, status });
  const updateParticipant = useUpdateParticipant(trainingId);
  const sendNow = useSendReminderNow(trainingId);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or email…"
          className="input max-w-xs"
        />
        <select className="input max-w-[180px]" value={status ?? ""} onChange={(e) => setStatus((e.target.value || undefined) as ParticipantStatus)}>
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-2 text-left">Name</th>
              <th className="p-2 text-left">Email</th>
              <th className="p-2 text-left">Status</th>
              <th className="p-2 text-left">Reminders</th>
              <th className="p-2 text-left">Last Reminder</th>
              <th className="p-2 text-left"></th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="p-2">{p.name}</td>
                <td className="p-2">{p.email}</td>
                <td className="p-2">
                  <select
                    className="rounded border border-slate-300 px-1.5 py-1 text-xs"
                    value={p.status}
                    onChange={(e) => updateParticipant.mutate({ participantId: p.id, patch: { status: e.target.value as ParticipantStatus } })}
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-2">{p.reminderCount}</td>
                <td className="p-2">{p.lastReminderAt ? new Date(p.lastReminderAt).toLocaleDateString() : "—"}</td>
                <td className="p-2">
                  {(p.status === "PENDING" || p.status === "DELAYED") && (
                    <button onClick={() => sendNow.mutate(p.id)} className="text-xs text-brand-600 hover:underline">
                      Send now
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RemindersTab({ trainingId }: { trainingId: string }) {
  const { data } = useReminders(trainingId);
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="p-2 text-left">Sent</th>
            <th className="p-2 text-left">Participant</th>
            <th className="p-2 text-left">Subject</th>
          </tr>
        </thead>
        <tbody>
          {data?.items.map((r) => (
            <tr key={r.id} className="border-t border-slate-100">
              <td className="p-2">{new Date(r.sentAt).toLocaleString()}</td>
              <td className="p-2">{r.participantName}</td>
              <td className="p-2">{r.subject}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AnalyticsTab({ trainingId }: { trainingId: string }) {
  const { data: snapshot } = useAnalytics(trainingId);
  const refresh = useRefreshAnalytics(trainingId);
  const { data: needsReview } = useReplies(trainingId, true);
  const resolve = useResolveReply(trainingId);

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button onClick={() => refresh.mutate()} disabled={refresh.isPending} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs">
          {refresh.isPending ? "Refreshing…" : "Refresh AI summary"}
        </button>
      </div>

      {snapshot && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Completion" value={`${snapshot.completionPercentage}%`} />
            <Kpi label="Avg submission" value={snapshot.avgSubmissionHours ? `${snapshot.avgSubmissionHours}h` : "—"} />
            <Kpi label="Reminders sent" value={String(snapshot.remindersSent)} />
            <Kpi label="Needs review" value={String(needsReview?.length ?? 0)} />
          </div>
          <div className="mb-4 rounded-md border border-slate-200 bg-white p-4">
            <h4 className="mb-1 text-sm font-semibold">AI Summary</h4>
            <p className="mb-3 text-sm text-slate-600">{snapshot.summaryText}</p>
            <h4 className="mb-1 text-sm font-semibold">Suggested improvements</h4>
            <p className="text-sm text-slate-600">{snapshot.suggestionsText}</p>
          </div>
        </>
      )}

      {!!needsReview?.length && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4">
          <h4 className="mb-2 text-sm font-semibold text-amber-800">Needs Review ({needsReview.length})</h4>
          {needsReview.map((r) => (
            <div key={r.id} className="mb-2 flex items-center justify-between gap-2 rounded bg-white p-2 text-sm">
              <div>
                <p className="font-medium">{r.participantName}</p>
                <p className="text-xs text-slate-500">"{r.rawBodyText.slice(0, 100)}"</p>
              </div>
              <select
                className="rounded border border-slate-300 px-1.5 py-1 text-xs"
                defaultValue=""
                onChange={(e) => e.target.value && resolve.mutate({ replyId: r.id, status: e.target.value as ParticipantStatus })}
              >
                <option value="" disabled>
                  Resolve as…
                </option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 text-center">
      <p className="text-lg font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}
