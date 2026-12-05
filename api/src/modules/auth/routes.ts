import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { buildOnboardingPlan, type SplitPreference } from "../trainingPlan/onboardingPlan.js";
import { sendError } from "../../utils/errors.js";
import { env } from "../../config/env.js";

const registerSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128)
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  password: z.string().min(8).max(128)
}).transform((value) => ({
  identifier: value.identifier ?? value.email ?? "",
  password: value.password
}));

const usernameSchema = z.string()
  .trim()
  .transform((value) => value.toLowerCase())
  .refine((value) => /^[a-z0-9_]{3,20}$/.test(value));

const profileSchema = z.object({
  username: usernameSchema.optional()
});

const onboardingSchema = z.object({
  username: usernameSchema,
  trainingDaysPerWeek: z.number().int().min(1).max(7),
  splitPreference: z.enum(["AUTO", "FULL_BODY", "UPPER_LOWER", "PPL"])
});

const authAttempts = new Map<string, { count: number; resetAt: number }>();
const authRateLimitWindowMs = 60 * 1000;
const authRateLimitMax = 10;

function rateLimitKey(request: FastifyRequest) {
  const route = request.routeOptions.url ?? request.url;
  return `${request.ip}:${route}`;
}

async function authRateLimit(request: FastifyRequest, reply: FastifyReply) {
  const now = Date.now();
  const key = rateLimitKey(request);
  const existing = authAttempts.get(key);
  const current = existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + authRateLimitWindowMs };
  current.count += 1;
  authAttempts.set(key, current);

  if (current.count > authRateLimitMax) {
    reply.header("Retry-After", Math.ceil((current.resetAt - now) / 1000).toString());
    return sendError(reply, 429, "Zu viele Versuche. Bitte warte kurz.");
  }
}

function safeUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    onboardingCompletedAt: user.onboardingCompletedAt
  };
}

function signAccessToken(app: FastifyInstance, user: any) {
  return app.jwt.sign(
    { sub: user.id, email: user.email, username: user.username ?? undefined, role: user.role },
    { expiresIn: env.JWT_ACCESS_TTL }
  );
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/auth/register", { preHandler: authRateLimit }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültige E-Mail oder ungültiges Passwort");

    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existing) return sendError(reply, 400, "Registrierung fehlgeschlagen");

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: { email: parsed.data.email, passwordHash },
      select: { id: true, email: true, username: true, role: true, onboardingCompletedAt: true }
    });

    const accessToken = signAccessToken(app, user);
    return reply.status(201).send({ accessToken, user: safeUser(user) });
  });

  app.post("/auth/login", { preHandler: authRateLimit }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success || !parsed.data.identifier.trim()) return sendError(reply, 400, "Ungültige Zugangsdaten");

    const identifier = parsed.data.identifier.trim();
    const emailParsed = z.string().email().safeParse(identifier);
    const user = emailParsed.success
      ? await prisma.user.findUnique({ where: { email: identifier.toLowerCase() } })
      : await prisma.user.findUnique({ where: { username: identifier.toLowerCase() } });
    if (!user) return sendError(reply, 401, "Ungültige Zugangsdaten");

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) return sendError(reply, 401, "Ungültige Zugangsdaten");

    const accessToken = signAccessToken(app, user);
    return { accessToken, user: safeUser(user) };
  });

  app.get("/auth/me", { preHandler: authRequired }, async (request) => {
    const payload = request.user as { sub: string };
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, username: true, role: true, onboardingCompletedAt: true }
    });
    return { user: user ? safeUser(user) : null };
  });

  app.patch("/auth/profile", { preHandler: authRequired }, async (request, reply) => {
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Username darf nur Kleinbuchstaben, Zahlen und Unterstriche enthalten");

    const payload = request.user as { sub: string };
    const current = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!current) return sendError(reply, 404, "User nicht gefunden");

    const data: { username?: string | null } = {};
    if (parsed.data.username !== undefined && parsed.data.username !== current.username) {
      const existing = await prisma.user.findUnique({ where: { username: parsed.data.username } });
      if (existing && existing.id !== current.id) return sendError(reply, 409, "Dieser Username ist bereits vergeben");
      data.username = parsed.data.username;
    }

    const user = await prisma.user.update({
      where: { id: current.id },
      data,
      select: { id: true, email: true, username: true, role: true, onboardingCompletedAt: true }
    });
    const accessToken = signAccessToken(app, user);
    return { accessToken, user: safeUser(user) };
  });

  app.post("/auth/onboarding", { preHandler: authRequired }, async (request, reply) => {
    const parsed = onboardingSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, "Ungültiges Onboarding");

    const planInput = buildOnboardingPlan(parsed.data.trainingDaysPerWeek, parsed.data.splitPreference as SplitPreference);
    if (!planInput) return sendError(reply, 400, "Diese Kombination aus Tagen und Split ist nicht möglich");

    const payload = request.user as { sub: string };
    const current = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!current) return sendError(reply, 404, "User nicht gefunden");
    if (current.onboardingCompletedAt) return sendError(reply, 400, "Onboarding ist bereits abgeschlossen");

    const existingUsername = await prisma.user.findUnique({ where: { username: parsed.data.username } });
    if (existingUsername && existingUsername.id !== current.id) return sendError(reply, 409, "Dieser Username ist bereits vergeben");

    const result = await prisma.$transaction(async (tx) => {
      const workoutLogCount = await tx.workoutLog.count({ where: { userId: current.id } });
      if (workoutLogCount === 0) {
        await tx.user.update({ where: { id: current.id }, data: { activeTrainingPlanId: null } });
        await tx.trainingPlan.deleteMany({ where: { ownerUserId: current.id } });
      }

      const plan = await tx.trainingPlan.create({
        data: {
          ownerUserId: current.id,
          name: planInput.name,
          description: planInput.description,
          days: {
            create: planInput.days.map((day) => ({
              weekday: day.weekday,
              title: day.title,
              focus: day.focus,
              sortOrder: day.sortOrder,
              exercises: {
                create: day.exercises.map((exercise) => ({
                  name: exercise.name,
                  warmupSets: exercise.warmupSets,
                  warmupReps: exercise.warmupReps,
                  warmupIntensity: exercise.warmupIntensity,
                  workingSets: exercise.workingSets,
                  repMin: exercise.repMin,
                  repMax: exercise.repMax,
                  category: exercise.category,
                  sortOrder: exercise.sortOrder
                }))
              }
            }))
          }
        }
      });
      const user = await tx.user.update({
        where: { id: current.id },
        data: {
          username: parsed.data.username,
          onboardingCompletedAt: new Date(),
          activeTrainingPlanId: plan.id
        },
        select: { id: true, email: true, username: true, role: true, onboardingCompletedAt: true }
      });
      return { user, plan };
    });

    const accessToken = signAccessToken(app, result.user);
    return { accessToken, user: safeUser(result.user), plan: result.plan };
  });

  app.post("/auth/logout", { preHandler: authRequired }, async () => ({ ok: true }));
}
