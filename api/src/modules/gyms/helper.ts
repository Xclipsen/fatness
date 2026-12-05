import { prisma } from "../../db/prisma.js";

export async function ensureActiveGym(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { activeGym: true }
  });

  if (user?.activeGym && user.activeGym.userId === userId) return user.activeGym;

  const existing = await prisma.gym.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" }
  });
  if (existing) {
    await prisma.user.update({ where: { id: userId }, data: { activeGymId: existing.id } });
    return existing;
  }

  const created = await prisma.gym.create({
    data: { userId, name: "Standard" }
  });
  await prisma.user.update({ where: { id: userId }, data: { activeGymId: created.id } });
  return created;
}

export function mapGym(gym: { id: string; name: string; createdAt: Date; updatedAt: Date }) {
  return {
    id: gym.id,
    name: gym.name,
    createdAt: gym.createdAt.toISOString(),
    updatedAt: gym.updatedAt.toISOString()
  };
}
