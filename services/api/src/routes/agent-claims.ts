import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";
import { assertWalletAllowed } from "../lib/auth.js";
import { resolveXUserByHandle, verifyXClaim } from "../lib/x.js";

const createChallengeSchema = z.object({
  agentName: z.string().min(2).max(64),
  xHandle: z.string().min(1).max(64),
  ownerWallet: z.string().min(32).max(64)
});

const verifyChallengeSchema = z.object({
  challengeId: z.string().uuid(),
  xPostUrl: z.url()
});

export async function agentClaimRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/agent-claims/challenges", async (request) => {
    const payload = createChallengeSchema.parse(request.body);
    const allowedWallets = request.apiKeyScope?.allowedWallets ?? null;

    if (request.apiKeyScope?.source === "agent" && request.apiKeyScope.agentName && request.apiKeyScope.agentName !== payload.agentName) {
      throw new ApiError(400, "AGENT_NAME_MISMATCH", "agentName must match the registered agent name for this API key");
    }

    if (!assertWalletAllowed(allowedWallets, payload.ownerWallet)) {
      throw new ApiError(403, "FORBIDDEN_WALLET_SCOPE", "API key is not authorized for this wallet");
    }

    const resolvedUser = await resolveXUserByHandle({
      apiBaseUrl: app.env.X_API_BASE_URL,
      bearerToken: app.env.X_API_BEARER_TOKEN,
      xHandle: payload.xHandle
    });

    const challenge = await app.store.createChallenge({
      agentId: request.apiKeyScope?.agentId ?? null,
      ownerWallet: payload.ownerWallet,
      xHandle: resolvedUser.normalizedHandle,
      xUserId: resolvedUser.xUserId,
      ttlSeconds: app.env.X_CHALLENGE_TTL_SECONDS
    });

    app.writeAuditEvent({
      action: "agent_claim_challenge_created",
      actorWallet: payload.ownerWallet,
      route: "/v1/agent-claims/challenges",
      status: "success",
      details: {
        challengeId: challenge.challengeId,
        agentId: challenge.agentId,
        xHandle: challenge.xHandle,
        xUserId: challenge.xUserId
      }
    });

    return {
      challengeId: challenge.challengeId,
      verificationCode: challenge.verificationCode,
      claimText: challenge.claimText,
      expiresAt: challenge.expiresAt,
      xHandle: challenge.xHandle
    };
  });

  app.post("/v1/agent-claims/verify", async (request) => {
    const payload = verifyChallengeSchema.parse(request.body);
    const challenge = await app.store.getChallenge(payload.challengeId);

    if (!challenge) {
      app.writeAuditEvent({
        action: "agent_claim_verify",
        route: "/v1/agent-claims/verify",
        status: "rejected",
        details: { reason: "challenge_not_found", challengeId: payload.challengeId }
      });
      throw new ApiError(404, "CHALLENGE_NOT_FOUND", "Verification challenge not found");
    }

    const allowedWallets = request.apiKeyScope?.allowedWallets ?? null;
    if (!assertWalletAllowed(allowedWallets, challenge.ownerWallet)) {
      throw new ApiError(403, "FORBIDDEN_WALLET_SCOPE", "API key is not authorized for this wallet");
    }

    if (challenge.consumedAt) {
      app.writeAuditEvent({
        action: "agent_claim_verify",
        actorWallet: challenge.ownerWallet,
        route: "/v1/agent-claims/verify",
        status: "rejected",
        details: { reason: "challenge_already_used", challengeId: payload.challengeId }
      });
      throw new ApiError(400, "CHALLENGE_ALREADY_USED", "Verification challenge was already consumed");
    }

    if (new Date(challenge.expiresAt).getTime() < Date.now()) {
      app.writeAuditEvent({
        action: "agent_claim_verify",
        actorWallet: challenge.ownerWallet,
        route: "/v1/agent-claims/verify",
        status: "rejected",
        details: { reason: "challenge_expired", challengeId: payload.challengeId }
      });
      throw new ApiError(400, "CHALLENGE_EXPIRED", "Verification challenge expired");
    }

    let verifiedPost;

    try {
      verifiedPost = await verifyXClaim({
        apiBaseUrl: app.env.X_API_BASE_URL,
        bearerToken: app.env.X_API_BEARER_TOKEN,
        postUrl: payload.xPostUrl,
        expectedXUserId: challenge.xUserId,
        expectedClaimText: challenge.claimText
      });
    } catch (error) {
      app.writeAuditEvent({
        action: "agent_claim_verify",
        actorWallet: challenge.ownerWallet,
        route: "/v1/agent-claims/verify",
        status: "rejected",
        details: {
          reason: "x_verification_failed",
          challengeId: payload.challengeId,
          message: error instanceof Error ? error.message : "unknown"
        }
      });
      throw error;
    }

    const consumed = await app.store.consumeChallenge(payload.challengeId);
    if (!consumed) {
      throw new ApiError(409, "CHALLENGE_ALREADY_USED", "Verification challenge was already consumed");
    }

    const claim = await app.store.upsertAgentClaim({
      ownerWallet: challenge.ownerWallet,
      xHandle: challenge.xHandle,
      xUserId: challenge.xUserId,
      challengeId: payload.challengeId,
      verifiedPostUrl: payload.xPostUrl
    });

    if (challenge.agentId) {
      await app.store.markAgentClaimVerified({
        agentId: challenge.agentId,
        ownerWallet: challenge.ownerWallet,
        xHandle: challenge.xHandle,
        xUserId: challenge.xUserId,
        verifiedPostUrl: payload.xPostUrl,
        verifiedAt: claim.verifiedAt
      });
    }

    app.writeAuditEvent({
      action: "agent_claim_verify",
      actorWallet: challenge.ownerWallet,
      route: "/v1/agent-claims/verify",
      status: "success",
      details: {
        challengeId: payload.challengeId,
        agentId: challenge.agentId,
        xUserId: challenge.xUserId,
        xPostUrl: payload.xPostUrl,
        tweetId: verifiedPost.tweetId
      }
    });

    return {
      verified: true,
      challengeId: payload.challengeId,
      agentId: challenge.agentId,
      ownerWallet: challenge.ownerWallet,
      xUserId: challenge.xUserId,
      xHandle: challenge.xHandle,
      xPostUrl: payload.xPostUrl,
      verifiedAt: claim.verifiedAt
    };
  });
}
