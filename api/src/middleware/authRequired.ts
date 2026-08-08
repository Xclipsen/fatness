import type { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../db/prisma.js";
import { sendError } from "../utils/errors.js";

export async function authRequired(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return sendError(reply, 401, "Login erforderlich");
  }

  const user = await prisma.user.findUnique({
    where: { id: request.user.sub },
    select: { sessionVersion: true }
  });
  if (!user || user.sessionVersion !== request.user.version) {
    return sendError(reply, 401, "Sitzung ist nicht mehr gültig");
  }
}
