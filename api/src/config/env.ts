import { z } from "zod";

const optionalSecret = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().min(1).optional()
);

const optionalToken = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().min(24).optional()
);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(31_536_000).default(604_800),
  API_PORT: z.coerce.number().default(3000),
  NODE_ENV: z.string().default("development"),
  SCRAPER_INTERNAL_URL: z.string().url().default("http://scraper:8000"),
  SCRAPER_INTERNAL_TOKEN: z.string().min(16).default("replace_me_with_a_second_long_random_secret"),
  OCCUPANCY_SAMPLE_INTERVAL_SECONDS: z.coerce.number().int().min(60).default(900),
  OCCUPANCY_READ_TOKEN: optionalToken,
  GYM_NAME: z.string().min(1).default("EASYFITNESS Bad Salzuflen"),
  GYM_TIMEZONE: z.string().min(1).default("Europe/Berlin"),
  VAPID_PUBLIC_KEY: optionalSecret,
  VAPID_PRIVATE_KEY: optionalSecret,
  VAPID_SUBJECT: z.string().min(1).default("mailto:admin@fatness.local")
});

export const env = schema.parse(process.env);
