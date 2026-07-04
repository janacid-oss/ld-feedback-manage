import { describe, expect, it } from "vitest";
import type { Participant, Training } from "@prisma/client";
import { addFrequency, renderReminder } from "../../src/services/reminder-engine/templateRenderer";

const training = {
  name: "React Basics",
  feedbackFormUrl: "https://forms.example.com/react-basics",
  emailTemplateSubject: "Reminder: {{training_name}}",
  emailTemplateBody: "Hi {{name}}, please submit feedback for {{training_name}} by {{deadline}}: {{form_link}}. Unknown: {{unknown_field}}",
  reminderEndAt: new Date("2026-08-01T00:00:00Z"),
} as Training;

const participant = { name: "Priya" } as Participant;

describe("renderReminder", () => {
  it("substitutes known merge fields", () => {
    const { subject, body } = renderReminder(training, participant);
    expect(subject).toBe("Reminder: React Basics");
    expect(body).toContain("Hi Priya");
    expect(body).toContain("please submit feedback for React Basics");
    expect(body).toContain("2026-08-01");
    expect(body).toContain("https://forms.example.com/react-basics");
  });

  it("leaves unrecognized merge fields untouched rather than blanking them", () => {
    const { body } = renderReminder(training, participant);
    expect(body).toContain("{{unknown_field}}");
  });

  it("falls back to 'as soon as possible' when there's no reminderEndAt", () => {
    const { body } = renderReminder({ ...training, reminderEndAt: null } as Training, participant);
    expect(body).toContain("as soon as possible");
  });
});

describe("addFrequency", () => {
  const from = new Date("2026-01-01T00:00:00Z");

  it("adds hours", () => {
    expect(addFrequency(from, 5, "HOURS").toISOString()).toBe("2026-01-01T05:00:00.000Z");
  });

  it("adds days", () => {
    expect(addFrequency(from, 2, "DAYS").toISOString()).toBe("2026-01-03T00:00:00.000Z");
  });
});
