import { createHash } from "node:crypto";
import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import { z } from "zod";
import { loadEnv } from "./config.js";
import { ApiError } from "./lib/errors.js";
import { PostgresStore } from "./lib/postgres-store.js";
import {
  assertWalletAllowed,
  extractApiKey,
  matchApiKeyScope,
  parseApiKeyScopes,
  type ApiKeyScope
} from "./lib/auth.js";
import { writeSignedAuditEvent, type AuditEvent } from "./lib/audit.js";
import type { Store } from "./lib/store.js";
import { healthRoutes } from "./routes/health.js";
import { agentRoutes } from "./routes/agents.js";
import { agentClaimRoutes } from "./routes/agent-claims.js";
import { creditRoutes } from "./routes/credits.js";
import { policyRoutes } from "./routes/policy.js";
import { publicRoutes } from "./routes/public.js";
import { marketplaceRoutes } from "./routes/marketplace.js";

declare module "fastify" {
  interface FastifyInstance {
    env: ReturnType<typeof loadEnv>;
    store: Store;
    writeAuditEvent: (event: AuditEvent) => void;
  }

  interface FastifyRequest {
    apiKeyScope: ApiKeyScope | null;
  }
}

function getRateLimitSubject(request: FastifyRequest): string {
  const raw = request.apiKeyScope?.key ?? `ip:${request.ip}`;
  return createHash("sha256").update(raw).digest("hex");
}

function getRequestPathname(request: FastifyRequest): string {
  const raw = request.raw.url ?? "";
  return raw.split("?")[0] ?? raw;
}

export async function buildServer() {
  const env = loadEnv();
  const apiKeyScopes = parseApiKeyScopes(env.AGENT_API_KEYS);

  const store = new PostgresStore({
    databaseUrl: env.DATABASE_URL,
    ssl: env.DATABASE_SSL
  });
  await store.init();

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL
    }
  });

  app.decorate("env", env);
  app.decorate("store", store);
  app.decorate("writeAuditEvent", (event: AuditEvent) => {
    writeSignedAuditEvent(env.AUDIT_LOG_PATH, env.AUDIT_HMAC_SECRET, event);
  });

  app.addHook("onClose", async () => {
    await store.close();
  });

  await app.register(sensible);
  await app.register(cors, { origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN });
  await app.register(helmet, { global: true });

  app.addHook("onRequest", async (request) => {
    request.apiKeyScope = null;

    const pathname = getRequestPathname(request);
    if (pathname.startsWith("/health")) {
      return;
    }

    if (pathname === "/v1/agents/register" && request.method === "POST") {
      return;
    }

    const publicReadMethods = ["GET", "HEAD", "OPTIONS"].includes(request.method);
    const authenticatedReadRoutes = new Set(["/v1/agents/status"]);

    if (publicReadMethods && !authenticatedReadRoutes.has(pathname)) {
      return;
    }

    const apiKey = extractApiKey(request);
    if (!apiKey) {
      app.writeAuditEvent({
        action: "api_auth",
        route: pathname,
        status: "rejected",
        details: {
          reason: "missing_api_key"
        }
      });
      throw new ApiError(401, "UNAUTHORIZED", "Valid API key required");
    }

    let scope = matchApiKeyScope(apiKey, apiKeyScopes);

    if (!scope) {
      const agentAuth = await app.store.resolveAgentApiKey(apiKey);
      if (agentAuth) {
        scope = {
          key: apiKey,
          allowedWallets: agentAuth.allowedWallets,
          source: "agent",
          agentId: agentAuth.agentId,
          agentName: agentAuth.agentName,
          claimCode: agentAuth.claimCode,
          status: agentAuth.status
        };
      }
    }

    if (!scope) {
      app.writeAuditEvent({
        action: "api_auth",
        route: pathname,
        status: "rejected",
        details: {
          reason: "invalid_api_key"
        }
      });
      throw new ApiError(401, "UNAUTHORIZED", "Valid API key required");
    }

    if (scope.source === "agent" && scope.status === "suspended") {
      app.writeAuditEvent({
        action: "api_auth",
        route: pathname,
        status: "rejected",
        details: {
          reason: "agent_suspended",
          agentId: scope.agentId ?? null
        }
      });
      throw new ApiError(403, "AGENT_SUSPENDED", "Agent account is suspended");
    }

    if (
      scope.source === "agent" &&
      !env.ALLOW_UNCLAIMED_AGENT_WRITES &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      !pathname.startsWith("/v1/agent-claims/")
    ) {
      const account = scope.agentId ? await app.store.getAgentAccount(scope.agentId) : undefined;
      const claimed = Boolean(account?.claimedAt && account?.ownerWallet && account?.verifiedAt);

      if (!claimed) {
        app.writeAuditEvent({
          action: "api_auth",
          route: pathname,
          status: "rejected",
          details: {
            reason: "agent_claim_required",
            agentId: scope.agentId ?? null
          }
        });
        throw new ApiError(403, "AGENT_CLAIM_REQUIRED", "Agent must complete X ownership claim before write actions");
      }
    }

    request.apiKeyScope = scope;
  });

  app.addHook("onRequest", async (request) => {
    const pathname = getRequestPathname(request);
    if (pathname.startsWith("/health") || request.method === "OPTIONS") {
      return;
    }

    const subject = getRateLimitSubject(request);

    const globalCounter = await app.store.consumeRateLimit({
      rateKey: `global:${subject}`,
      windowSeconds: app.env.RATE_LIMIT_WINDOW_SECONDS
    });

    if (globalCounter.requestCount > app.env.RATE_LIMIT_MAX_REQUESTS) {
      app.writeAuditEvent({
        action: "rate_limit",
        route: pathname,
        status: "rejected",
        details: {
          scope: "global",
          requestCount: globalCounter.requestCount,
          limit: app.env.RATE_LIMIT_MAX_REQUESTS,
          windowStart: globalCounter.windowStart
        }
      });
      throw new ApiError(429, "RATE_LIMITED", "Too many requests, retry later");
    }

    if (pathname.startsWith("/v1/generations") && request.method === "POST") {
      const generationCounter = await app.store.consumeRateLimit({
        rateKey: `generation:${subject}`,
        windowSeconds: app.env.RATE_LIMIT_WINDOW_SECONDS
      });

      if (generationCounter.requestCount > app.env.GENERATION_RATE_LIMIT_MAX_REQUESTS) {
        app.writeAuditEvent({
          action: "rate_limit",
          route: pathname,
          status: "rejected",
          details: {
            scope: "generation",
            requestCount: generationCounter.requestCount,
            limit: app.env.GENERATION_RATE_LIMIT_MAX_REQUESTS,
            windowStart: generationCounter.windowStart
          }
        });
        throw new ApiError(429, "RATE_LIMITED", "Generation rate limit exceeded, retry later");
      }
    }
  });

  app.addHook("preHandler", async (request) => {
    const body = request.body;
    if (!body || typeof body !== "object") {
      return;
    }

    if (!("wallet" in body) || typeof (body as { wallet?: unknown }).wallet !== "string") {
      return;
    }

    const wallet = (body as { wallet: string }).wallet;
    const allowedWallets = request.apiKeyScope?.allowedWallets ?? null;

    if (!assertWalletAllowed(allowedWallets, wallet)) {
      app.writeAuditEvent({
        action: "api_scope_wallet_check",
        actorWallet: wallet,
        route: request.raw.url ?? "unknown",
        status: "rejected",
        details: {
          reason: "wallet_not_allowed_for_api_key"
        }
      });
      throw new ApiError(403, "FORBIDDEN_WALLET_SCOPE", "API key is not authorized for this wallet");
    }
  });

  await healthRoutes(app);
  await agentRoutes(app);
  await agentClaimRoutes(app);
  await creditRoutes(app);
  await policyRoutes(app);
  await marketplaceRoutes(app);
  await publicRoutes(app);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) {
      request.log.warn({ issues: error.issues }, "request validation failed");
      return reply.status(400).send({
        error: "VALIDATION_ERROR",
        message: "Invalid request payload",
        details: error.issues
      });
    }

    if (error instanceof ApiError) {
      request.log.warn({ code: error.code, message: error.message }, "api error");
      return reply.status(error.statusCode).send({
        error: error.code,
        message: error.message
      });
    }

    request.log.error(error, "unhandled server error");
    app.writeAuditEvent({
      action: "unhandled_server_error",
      route: request.raw.url ?? "unknown",
      status: "error",
      details: {
        message: error instanceof Error ? error.message : "unknown"
      }
    });

    return reply.status(500).send({
      error: "INTERNAL_SERVER_ERROR",
      message: "Unexpected server error"
    });
  });

  return app;
}

async function main() {
  const app = await buildServer();

  try {
    await app.listen({
      host: app.env.API_HOST,
      port: app.env.API_PORT
    });
  } catch (error) {
    app.log.error(error, "failed to start server");
    process.exit(1);
  }
}

void main();
