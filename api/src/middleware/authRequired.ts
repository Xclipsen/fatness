import type { FastifyReply, FastifyRequest } from "fastify";
import { sendError } from "../utils/errors.js";

export async function authRequired(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return sendError(reply, 401, "Login erforderlich");
  }
}
