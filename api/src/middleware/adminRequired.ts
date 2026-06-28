import type { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../db/prisma.js";
import { authRequired } from "./authRequired.js";
import { sendError } from "../utils/errors.js";

export async function adminRequired(request: FastifyRequest, reply: FastifyReply) {
  await authRequired(request, reply);
  if (reply.sent) return;

  const payload = request.user as { sub: string };
  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { role: true } });
  if (user?.role !== "ADMIN") return sendError(reply, 403, "Admin-Rechte erforderlich");
}
