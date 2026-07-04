import { PrismaClient } from "@prisma/client";

// One client for the whole process — Cloud Run keeps an instance warm between
// requests, so this is a singleton rather than created per-request.
export const prisma = new PrismaClient();
