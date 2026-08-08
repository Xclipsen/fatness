import type { FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { env } from "../../config/env.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const authSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8)
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/auth/register", async (_request, reply) => (
    sendError(reply, 403, "Registrierung ist deaktiviert", "REGISTRATION_DISABLED")
  ));

  app.post("/auth/login", async (request, reply) => {
    const parsed = authSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige E-Mail oder ungültiges Passwort");

    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user) return sendError(reply, 401, "Ungültige E-Mail oder ungültiges Passwort");

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) return sendError(reply, 401, "Ungültige E-Mail oder ungültiges Passwort");

    const accessToken = app.jwt.sign(
      { sub: user.id, email: user.email, role: user.role, version: user.sessionVersion },
      { expiresIn: env.JWT_ACCESS_TOKEN_TTL_SECONDS }
    );
    return { accessToken, user: { id: user.id, email: user.email, role: user.role } };
  });

  app.get("/auth/me", { preHandler: authRequired }, async (request) => {
    const payload = request.user as { sub: string };
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true }
    });
    return { user };
  });

  app.post("/auth/logout", { preHandler: authRequired }, async (request) => {
    await prisma.user.update({
      where: { id: request.user.sub },
      data: { sessionVersion: { increment: 1 } }
    });
    return { ok: true };
  });
}
