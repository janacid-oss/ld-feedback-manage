import { Participant, Training } from "@prisma/client";

const MERGE_FIELDS: Record<string, (t: Training, p: Participant) => string> = {
  name: (_t, p) => p.name,
  training_name: (t) => t.name,
  form_link: (t) => t.feedbackFormUrl,
  deadline: (t) =>
    t.reminderEndAt ? t.reminderEndAt.toISOString().slice(0, 10) : "as soon as possible",
};

function render(text: string, training: Training, participant: Participant): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => {
    const resolver = MERGE_FIELDS[key];
    return resolver ? resolver(training, participant) : `{{${key}}}`;
  });
}

export function renderReminder(training: Training, participant: Participant): { subject: string; body: string } {
  return {
    subject: render(training.emailTemplateSubject, training, participant),
    body: render(training.emailTemplateBody, training, participant),
  };
}

export function addFrequency(from: Date, value: number, unit: "HOURS" | "DAYS"): Date {
  const ms = unit === "HOURS" ? value * 3600_000 : value * 86_400_000;
  return new Date(from.getTime() + ms);
}
