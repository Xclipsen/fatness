import type { FastifyReply } from "fastify";

export function sendError(reply: FastifyReply, statusCode: number, message: string, code?: string) {
  return reply.status(statusCode).send({ error: { message, ...(code ? { code } : {}) } });
}
