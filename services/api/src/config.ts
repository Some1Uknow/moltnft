import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotEnv } from "dotenv";
import { z } from "zod";

function loadEnvFiles(): void {
  const cwd = process.cwd();
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = resolve(moduleDir, "../../..");

  const candidates = [
    resolve(cwd, ".env.local"),
    resolve(repoRoot, ".env.local"),
    resolve(cwd, ".env"),
    resolve(repoRoot, ".env")
  ];

  const seen = new Set<string>();

  for (const filePath of candidates) {
    if (seen.has(filePath)) {
      continue;
    }

    seen.add(filePath);

    if (!existsSync(filePath)) {
      continue;
    }

    loadDotEnv({ path: filePath, override: false });
  }
}

function envBoolean(defaultValue: boolean) {
  return z
    .string()
    .default(defaultValue ? "true" : "false")
    .transform((value) => {
      const normalized = value.trim().toLowerCase();

      if (["1", "true", "yes", "on"].includes(normalized)) {
        return true;
      }

      if (["0", "false", "no", "off"].includes(normalized)) {
        return false;
      }

      throw new Error(`Invalid boolean value: ${value}`);
    });
}

loadEnvFiles();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(8787),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  SOLANA_CLUSTER: z.enum(["devnet", "mainnet-beta", "testnet", "localnet"]).default("devnet"),
  SOLANA_RPC_URL: z.string().url().default("https://api.devnet.solana.com"),
  SOLANA_MARKETPLACE_PROGRAM_ID: z
    .string()
    .default("")
    .refine((value) => value === "" || (value.length >= 32 && value.length <= 64), {
      message: "SOLANA_MARKETPLACE_PROGRAM_ID must be empty or a valid base58 public key"
    }),
  SOLANA_USDC_MINT: z.string().default("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"),
  SOLANA_USDC_TREASURY_ATA: z.string().min(32).max(64),
  AGENT_API_KEYS: z.string().default(""),
  DATABASE_URL: z.string().url(),
  DATABASE_SSL: envBoolean(false),
  AUDIT_LOG_PATH: z.string().default("./data/audit.log"),
  AUDIT_HMAC_SECRET: z.string().min(16),
  X_API_BEARER_TOKEN: z.string().min(1),
  X_API_BASE_URL: z.string().url().default("https://api.x.com"),
  X_CHALLENGE_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  ALLOW_UNCLAIMED_AGENT_WRITES: envBoolean(true),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
  GENERATION_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
  AGENT_COSIGN_THRESHOLD_USDC: z.coerce.number().positive().default(25),
  CREDITS_PER_USDC: z.coerce.number().int().positive().default(2),
  MAX_UPLOAD_IMAGE_BYTES: z.coerce.number().int().positive().max(50 * 1024 * 1024).default(10 * 1024 * 1024),
  PINATA_JWT: z.string().default(""),
  PINATA_API_BASE_URL: z.string().url().default("https://api.pinata.cloud"),
  PINATA_GATEWAY_BASE_URL: z.string().url().default("https://gateway.pinata.cloud/ipfs")
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const env = envSchema.parse(process.env);

  if (env.NODE_ENV === "production" && env.CORS_ORIGIN === "*") {
    throw new Error("CORS_ORIGIN cannot be '*' in production");
  }

  return env;
}
