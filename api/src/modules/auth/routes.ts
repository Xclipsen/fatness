import type { FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";

const authSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8)
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/auth/register", async (request, reply) => {
    const parsed = authSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige E-Mail oder ungültiges Passwort");

    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existing) return sendError(reply, 409, "Diese E-Mail ist bereits registriert");

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: { email: parsed.data.email, passwordHash },
      select: { id: true, email: true, role: true }
    });

    const accessToken = app.jwt.sign({ sub: user.id, email: user.email, role: user.role });
    return reply.status(201).send({ accessToken, user });
  });

  app.post("/auth/login", async (request, reply) => {
    const parsed = authSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige E-Mail oder ungültiges Passwort");

    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user) return sendError(reply, 401, "Ungültige E-Mail oder ungültiges Passwort");

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) return sendError(reply, 401, "Ungültige E-Mail oder ungültiges Passwort");

    const accessToken = app.jwt.sign({ sub: user.id, email: user.email, role: user.role });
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

  app.post("/auth/logout", { preHandler: authRequired }, async () => ({ ok: true }));
}
