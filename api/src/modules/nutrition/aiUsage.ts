import type { AiRequestType } from "@prisma/client";
import { prisma } from "../../db/prisma.js";

type UsageValues = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  reasoningTokens: number | null;
  cachedTokens: number | null;
  costUsd: number | null;
};

export type AiUsageInput = {
  userId: string | null;
  requestType: AiRequestType;
  provider: string;
  model: string;
  status: "SUCCESS" | "ERROR" | "FALLBACK";
  responseBody?: unknown;
  sourceId?: string | null;
  errorMessage?: string | null;
};

function numberFrom(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function estimateCostUsd(model: string, promptTokens: number, completionTokens: number) {
  if (model !== "openai/gpt-4o-mini") return null;
  return (promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000;
}

export function extractOpenRouterUsage(responseBody: unknown): UsageValues {
  const usage = responseBody && typeof responseBody === "object" && "usage" in responseBody
    ? (responseBody as { usage?: Record<string, unknown> }).usage ?? {}
    : {};
  const promptTokens = numberFrom(usage.prompt_tokens ?? usage.promptTokens) ?? 0;
  const completionTokens = numberFrom(usage.completion_tokens ?? usage.completionTokens) ?? 0;
  const totalTokens = numberFrom(usage.total_tokens ?? usage.totalTokens) ?? promptTokens + completionTokens;
  const reasoningTokens = numberFrom(usage.reasoning_tokens ?? usage.reasoningTokens);
  const cachedTokens = numberFrom(usage.cached_tokens ?? usage.cachedTokens);
  const costUsd = numberFrom(usage.cost_usd ?? usage.costUsd ?? usage.cost);

  return {
    promptTokens,
    completionTokens,
    totalTokens,
    reasoningTokens,
    cachedTokens,
    costUsd
  };
}

export async function recordAiUsage(input: AiUsageInput) {
  const usage = extractOpenRouterUsage(input.responseBody);
  const fallbackCost = usage.costUsd ?? estimateCostUsd(input.model, usage.promptTokens, usage.completionTokens);
  await prisma.aiUsageLog.create({
    data: {
      userId: input.userId,
      requestType: input.requestType,
      provider: input.provider,
      model: input.model,
      status: input.status,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      reasoningTokens: usage.reasoningTokens,
      cachedTokens: usage.cachedTokens,
      costUsd: fallbackCost,
      sourceId: input.sourceId ?? null,
      errorMessage: input.errorMessage ?? null
    }
  });
}
