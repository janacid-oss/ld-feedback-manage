import { prisma } from "../db/prisma";
import { VerifiedGoogleUser } from "../integrations/google-auth/verifyIdToken";

export async function upsertUser(verified: VerifiedGoogleUser) {
  return prisma.user.upsert({
    where: { googleSub: verified.googleSub },
    create: {
      googleSub: verified.googleSub,
      email: verified.email,
      name: verified.name,
      pictureUrl: verified.pictureUrl,
    },
    update: {
      email: verified.email,
      name: verified.name,
      pictureUrl: verified.pictureUrl,
      lastLoginAt: new Date(),
    },
  });
}
