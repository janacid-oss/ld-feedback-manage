import { useState, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useCreateTraining, useImportPreview } from "../hooks/useTrainings";
import { ParticipantImportPreviewResponse } from "../api/types";

const STEPS = ["Basics", "Participants", "Reminders", "Template"] as const;

export function CreateTraining() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const importPreview = useImportPreview();
  const createTraining = useCreateTraining();
  const [preview, setPreview] = useState<ParticipantImportPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    trainingDate: "",
    feedbackFormUrl: "",
    responseSheetUrl: "",
    emailColumnHeader: "",
    reminderStartAt: "",
    reminderFrequencyValue: 2,
    reminderFrequencyUnit: "DAYS" as "HOURS" | "DAYS",
    reminderEndAt: "",
    maxReminderCount: "",
    emailTemplateSubject: "Reminder: Please share your feedback for {{training_name}}",
    emailTemplateBody:
      "Hi {{name}}, just a friendly reminder to submit your feedback for {{training_name}} by {{deadline}}: {{form_link}}",
  });

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleFile(file: File) {
    const result = await importPreview.mutateAsync(file);
    setPreview(result);
  }

  async function submit(action: "draft" | "start") {
    setError(null);
    if (!form.reminderEndAt && !form.maxReminderCount) {
      setError("Set a reminder end date or a maximum reminder count.");
      return;
    }
    try {
      const training = await createTraining.mutateAsync({
        name: form.name,
        trainingDate: form.trainingDate,
        feedbackFormUrl: form.feedbackFormUrl,
        responseSheetUrl: form.responseSheetUrl,
        emailColumnHeader: form.emailColumnHeader || undefined,
        reminderStartAt: form.reminderStartAt,
        reminderFrequencyValue: Number(form.reminderFrequencyValue),
        reminderFrequencyUnit: form.reminderFrequencyUnit,
        reminderEndAt: form.reminderEndAt || null,
        maxReminderCount: form.maxReminderCount ? Number(form.maxReminderCount) : null,
        emailTemplateSubject: form.emailTemplateSubject,
        emailTemplateBody: form.emailTemplateBody,
        importToken: preview?.importToken,
        action,
      });
      navigate(`/trainings/${training.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <div className="max-w-2xl">
      <h2 className="mb-4 text-xl font-semibold text-slate-900">Create Training</h2>

      <div className="mb-6 flex gap-2">
        {STEPS.map((label, i) => (
          <button
            key={label}
            onClick={() => setStep(i)}
            className={`flex-1 rounded-md border px-2 py-2 text-xs font-medium ${
              step === i ? "border-brand-600 text-brand-600" : "border-slate-200 text-slate-500"
            }`}
          >
            {i + 1}. {label}
          </button>
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-3">
          <Field label="Training Name">
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Training Date">
            <input type="date" className="input" value={form.trainingDate} onChange={(e) => set("trainingDate", e.target.value)} />
          </Field>
          <Field label="Feedback Form URL">
            <input className="input" value={form.feedbackFormUrl} onChange={(e) => set("feedbackFormUrl", e.target.value)} />
          </Field>
          <Field label="Google Form Response Sheet URL">
            <input className="input" value={form.responseSheetUrl} onChange={(e) => set("responseSheetUrl", e.target.value)} />
          </Field>
          <Field label="Email column header (leave blank for default 'Email Address')">
            <input className="input" value={form.emailColumnHeader} onChange={(e) => set("emailColumnHeader", e.target.value)} />
          </Field>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
            className="block text-sm"
          />
          {importPreview.isPending && <p className="text-sm text-slate-500">Parsing…</p>}
          {preview && (
            <div>
              <p className="mb-2 text-sm text-slate-600">
                {preview.validCount} valid, {preview.invalidCount} invalid row(s).
              </p>
              <div className="max-h-64 overflow-y-auto rounded-md border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="p-2 text-left">Name</th>
                      <th className="p-2 text-left">Email</th>
                      <th className="p-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.rowNumber} className="border-t border-slate-100">
                        <td className="p-2">{r.name}</td>
                        <td className="p-2">{r.email}</td>
                        <td className={`p-2 ${r.valid ? "text-emerald-600" : "text-red-600"}`}>{r.valid ? "OK" : r.issue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <Field label="Reminder Start Date & Time">
            <input type="datetime-local" className="input" value={form.reminderStartAt} onChange={(e) => set("reminderStartAt", e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Field label="Frequency">
              <input type="number" min={1} className="input" value={form.reminderFrequencyValue} onChange={(e) => set("reminderFrequencyValue", Number(e.target.value))} />
            </Field>
            <Field label="Unit">
              <select className="input" value={form.reminderFrequencyUnit} onChange={(e) => set("reminderFrequencyUnit", e.target.value as "HOURS" | "DAYS")}>
                <option value="DAYS">Days</option>
                <option value="HOURS">Hours</option>
              </select>
            </Field>
          </div>
          <p className="text-xs text-slate-500">Set at least one stop condition:</p>
          <div className="flex gap-2">
            <Field label="Reminder End Date">
              <input type="date" className="input" value={form.reminderEndAt} onChange={(e) => set("reminderEndAt", e.target.value)} />
            </Field>
            <Field label="Max Reminder Count">
              <input type="number" min={1} className="input" value={form.maxReminderCount} onChange={(e) => set("maxReminderCount", e.target.value)} />
            </Field>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <Field label="Email Subject">
            <input className="input" value={form.emailTemplateSubject} onChange={(e) => set("emailTemplateSubject", e.target.value)} />
          </Field>
          <Field label="Email Body">
            <textarea className="input min-h-[100px]" value={form.emailTemplateBody} onChange={(e) => set("emailTemplateBody", e.target.value)} />
          </Field>
          <p className="text-xs text-slate-500">Merge fields: {"{{name}} {{training_name}} {{form_link}} {{deadline}}"}</p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-6 flex justify-between">
        <div className="flex gap-2">
          {step > 0 && (
            <button onClick={() => setStep((s) => s - 1)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Back
            </button>
          )}
          {step < STEPS.length - 1 && (
            <button onClick={() => setStep((s) => s + 1)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Next
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <button
            disabled={createTraining.isPending}
            onClick={() => submit("draft")}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            Save Draft
          </button>
          <button
            disabled={createTraining.isPending}
            onClick={() => submit("start")}
            className="rounded-md bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700"
          >
            Start Training
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}
