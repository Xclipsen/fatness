import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authRequired } from "../../middleware/authRequired.js";
import { sendError } from "../../utils/errors.js";
import { ensureActiveTrainingPlan, mapDay } from "../trainingPlan/routes.js";
import { parseDateKey, toDateKey, weekdayForDate, weekDateKeys } from "./date.js";

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const weekQuerySchema = z.object({ weekStart: dateKeySchema });
const skipSchema = z.object({ trainingDayId: z.string().uuid() });

export function scheduleStatus(input: {
  hasDay: boolean;
  active: boolean;
  completed: boolean;
  skipped: boolean;
}) {
  if (!input.hasDay) return "rest" as const;
  if (input.active) return "active" as const;
  if (input.completed) return "completed" as const;
  if (input.skipped) return "skipped" as const;
  return "planned" as const;
}

export async function trainingScheduleRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authRequired);

  app.get("/training-schedule/week", async (request, reply) => {
    const parsed = weekQuerySchema.safeParse(request.query);
    const weekStart = parsed.success ? parseDateKey(parsed.data.weekStart) : null;
    if (!weekStart || weekdayForDate(weekStart) !== "monday") {
      return sendError(reply, 400, "weekStart muss ein gültiger Montag sein");
    }

    const user = request.user as { sub: string };
    const plan = await ensureActiveTrainingPlan(user.sub);
    const dates = weekDateKeys(weekStart);
    const endDate = parseDateKey(dates[6].date)!;
    const [skips, workoutLogs, activeWorkout] = await Promise.all([
      prisma.trainingDaySkip.findMany({
        where: { userId: user.sub, scheduledForDate: { gte: weekStart, lte: endDate } }
      }),
      prisma.workoutLog.findMany({
        where: {
          userId: user.sub,
          scheduledForDate: { gte: weekStart, lte: endDate },
          trainingDay: { trainingPlanId: plan.id }
        },
        select: { id: true, trainingDayId: true, scheduledForDate: true }
      }),
      prisma.activeWorkout.findUnique({
        where: { userId: user.sub },
        select: { trainingDayId: true, scheduledForDate: true }
      })
    ]);

    const dayByWeekday = new Map(plan.days.filter((day) => day.weekday).map((day) => [day.weekday!, day]));
    const skipByDate = new Map(skips.map((skip) => [toDateKey(skip.scheduledForDate)!, skip]));
    const logsByDate = new Map<string, typeof workoutLogs>();
    for (const log of workoutLogs) {
      const date = toDateKey(log.scheduledForDate);
      if (!date) continue;
      const entries = logsByDate.get(date) ?? [];
      entries.push(log);
      logsByDate.set(date, entries);
    }
    const activeDate = toDateKey(activeWorkout?.scheduledForDate);

    return {
      weekStart: dates[0].date,
      slots: dates.map(({ date, weekday }) => {
        const day = dayByWeekday.get(weekday) ?? null;
        const log = day ? logsByDate.get(date)?.find((entry) => entry.trainingDayId === day.id) : undefined;
        const skipped = day && skipByDate.get(date)?.trainingDayId === day.id;
        const active = Boolean(day && activeDate === date && activeWorkout?.trainingDayId === day.id);
        return {
          date,
          weekday,
          trainingDay: day ? mapDay(day) : null,
          status: scheduleStatus({ hasDay: Boolean(day), active, completed: Boolean(log), skipped: Boolean(skipped) }),
          workoutLogId: log?.id ?? null
        };
      })
    };
  });

  app.put("/training-schedule/skips/:date", async (request, reply) => {
    const params = request.params as { date: string };
    const body = skipSchema.safeParse(request.body);
    const scheduledForDate = parseDateKey(params.date);
    if (!body.success || !scheduledForDate) return sendError(reply, 400, "Ungültiger Trainingstag");

    const user = request.user as { sub: string };
    const plan = await ensureActiveTrainingPlan(user.sub);
    const day = plan.days.find((candidate) => candidate.id === body.data.trainingDayId);
    if (!day) return sendError(reply, 404, "Training nicht gefunden");
    if (!day.weekday || day.weekday !== weekdayForDate(scheduledForDate)) {
      return sendError(reply, 409, "Training ist diesem Wochentag nicht zugeordnet", "SCHEDULE_DATE_MISMATCH");
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.sub} FOR UPDATE`;
      const activeWorkout = await tx.activeWorkout.findFirst({
        where: { userId: user.sub, trainingDayId: day.id, scheduledForDate },
        select: { id: true }
      });
      if (activeWorkout) return { status: "active" as const };
      const completed = await tx.workoutLog.findFirst({
        where: { userId: user.sub, scheduledForDate, trainingDayId: day.id },
        select: { id: true }
      });
      if (completed) return { status: "completed" as const };
      const skip = await tx.trainingDaySkip.upsert({
        where: { userId_scheduledForDate: { userId: user.sub, scheduledForDate } },
        create: { userId: user.sub, trainingDayId: day.id, scheduledForDate },
        update: { trainingDayId: day.id }
      });
      return { status: "ok" as const, skip };
    });

    if (result.status === "active") return sendError(reply, 409, "Beende oder verwirf zuerst dein laufendes Training", "ACTIVE_WORKOUT_CONFLICT");
    if (result.status === "completed") return sendError(reply, 409, "Dieses Training ist bereits erledigt", "SCHEDULE_ALREADY_COMPLETED");
    return { skip: { ...result.skip, scheduledForDate: toDateKey(result.skip.scheduledForDate) } };
  });

  app.delete("/training-schedule/skips/:date", async (request, reply) => {
    const user = request.user as { sub: string };
    const { date } = request.params as { date: string };
    const scheduledForDate = parseDateKey(date);
    if (!scheduledForDate) return sendError(reply, 400, "Ungültiges Datum");
    await prisma.trainingDaySkip.deleteMany({ where: { userId: user.sub, scheduledForDate } });
    return { ok: true };
  });
}
