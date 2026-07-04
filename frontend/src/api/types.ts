export type TrainingStatus = "DRAFT" | "RUNNING" | "PAUSED" | "COMPLETED";
export type ParticipantStatus = "PENDING" | "COMPLETED" | "DELAYED" | "OPTED_OUT" | "EXCLUDED" | "INVALID_EMAIL";
export type ReplyCategory = "DELAYED" | "EXCLUDED" | "OPTED_OUT" | "CLAIMS_COMPLETED" | "UNCLEAR";
export type ReportType = "PARTICIPANT_STATUS" | "PENDING" | "COMPLETED" | "REMINDER_HISTORY" | "AI_INSIGHTS";

export interface User {
  id: string;
  email: string;
  name: string;
  pictureUrl?: string | null;
}

export interface TrainingListItem {
  id: string;
  name: string;
  status: TrainingStatus;
  trainingDate: string;
  participantCount: number;
  completedCount: number;
  pendingCount: number;
  reminderCount: number;
  completionPercentage: number;
}

export interface Training extends TrainingListItem {
  feedbackFormUrl: string;
  responseSheetUrl: string;
  emailColumnHeader: string;
  reminderStartAt: string;
  reminderFrequencyValue: number;
  reminderFrequencyUnit: "HOURS" | "DAYS";
  reminderEndAt: string | null;
  maxReminderCount: number | null;
  emailTemplateSubject: string;
  emailTemplateBody: string;
  createdAt: string;
}

export interface CreateTrainingInput {
  name: string;
  trainingDate: string;
  feedbackFormUrl: string;
  responseSheetUrl: string;
  emailColumnHeader?: string;
  reminderStartAt: string;
  reminderFrequencyValue: number;
  reminderFrequencyUnit: "HOURS" | "DAYS";
  reminderEndAt?: string | null;
  maxReminderCount?: number | null;
  emailTemplateSubject: string;
  emailTemplateBody: string;
  importToken?: string;
  action: "draft" | "start";
}

export interface Participant {
  id: string;
  name: string;
  email: string;
  department: string | null;
  status: ParticipantStatus;
  submittedAt: string | null;
  reminderCount: number;
  lastReminderAt: string | null;
  nextReminderAt: string | null;
  statusReason: string | null;
}

export interface ParticipantImportPreviewRow {
  rowNumber: number;
  name: string;
  email: string;
  department: string | null;
  valid: boolean;
  issue: string | null;
}

export interface ParticipantImportPreviewResponse {
  importToken: string;
  rows: ParticipantImportPreviewRow[];
  validCount: number;
  invalidCount: number;
}

export interface Reminder {
  id: string;
  participantId: string;
  participantName: string;
  sentAt: string;
  subject: string;
}

export interface EmailReplyWithClassification {
  id: string;
  participantId: string;
  participantName: string;
  receivedAt: string;
  rawBodyText: string;
  classification: {
    category: ReplyCategory;
    confidence: number;
    needsReview: boolean;
    actionTaken: string | null;
  } | null;
}

export interface AnalyticsSnapshot {
  generatedAt: string;
  completionPercentage: number;
  avgSubmissionHours: number | null;
  remindersSent: number;
  summaryText: string;
  suggestionsText: string;
}

export interface AssistantPendingAction {
  actionToken: string;
  summary: string;
  expiresAt: string;
}

export interface AssistantMessageResponse {
  conversationId: string;
  reply: string;
  pendingAction: AssistantPendingAction | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
}
