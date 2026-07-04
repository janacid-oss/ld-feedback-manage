import { prisma } from "../../db/prisma";
import { AmbiguousMatchError, NotFoundError } from "../errors";

export async function resolveTrainingByName(name: string) {
  const matches = await prisma.training.findMany({
    where: { deletedAt: null, name: { contains: name, mode: "insensitive" } },
  });
  if (matches.length === 0) throw new NotFoundError(`No training found matching "${name}"`);
  if (matches.length > 1) {
    throw new AmbiguousMatchError(
      `Multiple trainings match "${name}": ${matches.map((m) => m.name).join(", ")}. Which one did you mean?`
    );
  }
  return matches[0];
}

export async function resolveParticipantByName(name: string, trainingId?: string) {
  const matches = await prisma.participant.findMany({
    where: { name: { contains: name, mode: "insensitive" }, ...(trainingId && { trainingId }) },
    include: { training: true },
  });
  if (matches.length === 0) throw new NotFoundError(`No participant found matching "${name}"`);
  if (matches.length > 1) {
    throw new AmbiguousMatchError(
      `Multiple participants match "${name}": ${matches
        .map((m) => `${m.name} (${m.training.name})`)
        .join(", ")}. Which one did you mean?`
    );
  }
  return matches[0];
}
