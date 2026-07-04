import { prisma } from "../db/prisma";

export async function logAction(params: {
  userId?: string | null;
  trainingId?: string | null;
  participantId?: string | null;
  action: string;
  detail?: Record<string, unknown>;
}) {
  await prisma.auditLog.create({
    data: {
      userId: params.userId ?? null,
      trainingId: params.trainingId ?? null,
      participantId: params.participantId ?? null,
      action: params.action,
      detail: params.detail ?? undefined,
    },
  });
}
