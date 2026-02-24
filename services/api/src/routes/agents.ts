import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";

const registerAgentSchema = z.object({
  name: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9 _.-]+$/, "Agent name can only include letters, numbers, spaces, dots, dashes, and underscores")
});

function getRequestOrigin(request: FastifyRequest): string {
  const protoHeader = request.headers["x-forwarded-proto"];
  const hostHeader = request.headers["x-forwarded-host"] ?? request.headers.host;
  const host = typeof hostHeader === "string" && hostHeader.length > 0 ? hostHeader.split(",")[0] : "localhost:8787";
  const fallbackProtocol = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
  const protocol = typeof protoHeader === "string" && protoHeader.length > 0 ? protoHeader.split(",")[0] : fallbackProtocol;
  return `${protocol}://${host}`;
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "23505");
}

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/agents/register", async (request) => {
    const payload = registerAgentSchema.parse(request.body);

    try {
      const registration = await app.store.registerAgent({
        agentName: payload.name
      });

      const origin = getRequestOrigin(request);

      app.writeAuditEvent({
        action: "agent_registration",
        route: "/v1/agents/register",
        status: "success",
        details: {
          agentId: registration.agent.agentId,
          agentName: registration.agent.agentName,
          slug: registration.agent.slug
        }
      });

      return {
        agent: {
          agentId: registration.agent.agentId,
          name: registration.agent.agentName,
          slug: registration.agent.slug,
          status: registration.agent.status,
          createdAt: registration.agent.createdAt
        },
        apiKey: registration.apiKey,
        claimCode: registration.agent.claimCode,
        claimUrl: `${origin}/claim/${registration.agent.claimCode}`,
        apiBaseUrl: origin,
        skillUrl: `${origin}/skill.md`,
        statusUrl: `${origin}/v1/agents/status`,
        nextSteps: [
          "Save apiKey immediately. It is only returned once.",
          "Create ownership challenge via POST /v1/agent-claims/challenges.",
          "Have your human post the claim text on X, then verify with POST /v1/agent-claims/verify."
        ]
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiError(409, "AGENT_NAME_CONFLICT", "Agent name is already registered. Pick another name.");
      }

      throw error;
    }
  });

  app.get("/v1/agents/status", async (request) => {
    const agentId = request.apiKeyScope?.agentId;

    if (!agentId) {
      throw new ApiError(403, "AGENT_KEY_REQUIRED", "This endpoint requires an agent registration API key");
    }

    const account = await app.store.getAgentAccount(agentId);
    if (!account) {
      throw new ApiError(404, "AGENT_NOT_FOUND", "Agent account not found");
    }

    const origin = getRequestOrigin(request);
    const claimed = Boolean(account.claimedAt && account.ownerWallet && account.verifiedAt);

    return {
      agent: {
        agentId: account.agentId,
        name: account.agentName,
        slug: account.slug,
        status: account.status,
        createdAt: account.createdAt
      },
      claim: {
        claimed,
        claimCode: claimed ? null : account.claimCode,
        claimUrl: claimed ? null : `${origin}/claim/${account.claimCode}`,
        ownerWallet: account.ownerWallet,
        xHandle: account.xHandle,
        xUserId: account.xUserId,
        verifiedAt: account.verifiedAt,
        verifiedPostUrl: account.verifiedPostUrl
      },
      policy: {
        cosignThresholdUsdc: app.env.AGENT_COSIGN_THRESHOLD_USDC,
        creditsPerUsdc: app.env.CREDITS_PER_USDC,
        generationModel: "google-nano-banana"
      }
    };
  });
}
