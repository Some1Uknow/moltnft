import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";
import { verifyUsdcPayment } from "../lib/solana.js";

const purchaseSchema = z.object({
  wallet: z.string().min(32).max(64),
  usdcAmountRaw: z.string().regex(/^[1-9]\d*$/),
  paymentSignature: z.string().min(32).max(128)
});

const generationSchema = z.object({
  wallet: z.string().min(32).max(64),
  prompt: z.string().min(3).max(2000),
  idempotencyKey: z.string().min(8).max(128)
});

const generatedAssetSchema = z.object({
  assetId: z.string().min(6).max(120)
});

const USDC_DECIMALS = 1_000_000n;

function getRequestOrigin(request: FastifyRequest): string {
  const protoHeader = request.headers["x-forwarded-proto"];
  const hostHeader = request.headers["x-forwarded-host"] ?? request.headers.host;
  const host = typeof hostHeader === "string" && hostHeader.length > 0 ? hostHeader.split(",")[0] : "localhost:8787";
  const fallbackProtocol = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
  const protocol = typeof protoHeader === "string" && protoHeader.length > 0 ? protoHeader.split(",")[0] : fallbackProtocol;
  return `${protocol}://${host}`;
}

function buildGeneratedImageUri(origin: string, prompt: string): string {
  const promptHash = createHash("sha256").update(prompt).digest("hex").slice(0, 12);
  return `${origin}/generated/${promptHash}-${randomUUID()}.png`;
}

export async function creditRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/credits/purchase", async (request) => {
    const payload = purchaseSchema.parse(request.body);
    const requestedAmountRaw = BigInt(payload.usdcAmountRaw);

    if (requestedAmountRaw % USDC_DECIMALS !== 0n) {
      throw new ApiError(400, "INVALID_USDC_AMOUNT", "usdcAmountRaw must be in whole USDC units for MVP");
    }

    const existing = await app.store.getPurchase(payload.paymentSignature);
    if (existing) {
      if (existing.wallet !== payload.wallet || existing.usdcAmountRaw !== payload.usdcAmountRaw) {
        app.writeAuditEvent({
          action: "credits_purchase",
          actorWallet: payload.wallet,
          route: "/v1/credits/purchase",
          status: "rejected",
          details: {
            reason: "payment_signature_replay_mismatch",
            paymentSignature: payload.paymentSignature
          }
        });
        throw new ApiError(
          409,
          "PAYMENT_SIGNATURE_REPLAY_MISMATCH",
          "Payment signature already used for a different purchase payload"
        );
      }

      return {
        wallet: existing.wallet,
        creditsGranted: existing.creditsGranted,
        balance: existing.balanceAfter,
        paymentSignature: existing.paymentSignature,
        idempotent: true
      };
    }

    const paymentVerified = await verifyUsdcPayment({
      rpcUrl: app.env.SOLANA_RPC_URL,
      signature: payload.paymentSignature,
      payerWallet: payload.wallet,
      usdcMint: app.env.SOLANA_USDC_MINT,
      treasuryAta: app.env.SOLANA_USDC_TREASURY_ATA,
      expectedAmountRaw: requestedAmountRaw
    });

    if (!paymentVerified) {
      app.writeAuditEvent({
        action: "credits_purchase",
        actorWallet: payload.wallet,
        route: "/v1/credits/purchase",
        status: "rejected",
        details: {
          reason: "usdc_payment_verification_failed",
          paymentSignature: payload.paymentSignature
        }
      });
      throw new ApiError(402, "PAYMENT_VERIFICATION_FAILED", "USDC payment verification failed");
    }

    const wholeUsdc = Number(requestedAmountRaw / USDC_DECIMALS);
    const creditsGranted = wholeUsdc * app.env.CREDITS_PER_USDC;

    if (!Number.isSafeInteger(creditsGranted) || creditsGranted <= 0) {
      throw new ApiError(400, "INVALID_CREDIT_CALCULATION", "Unable to compute granted credits");
    }

    const record = await app.store.recordCreditPurchase({
      paymentSignature: payload.paymentSignature,
      wallet: payload.wallet,
      usdcAmountRaw: payload.usdcAmountRaw,
      creditsGranted
    });

    if (record.wallet !== payload.wallet || record.usdcAmountRaw !== payload.usdcAmountRaw) {
      throw new ApiError(
        409,
        "PAYMENT_SIGNATURE_REPLAY_MISMATCH",
        "Payment signature already used for a different purchase payload"
      );
    }

    app.writeAuditEvent({
      action: "credits_purchase",
      actorWallet: payload.wallet,
      route: "/v1/credits/purchase",
      status: "success",
      details: {
        paymentSignature: payload.paymentSignature,
        usdcAmountRaw: payload.usdcAmountRaw,
        creditsGranted
      }
    });

    return {
      wallet: record.wallet,
      creditsGranted: record.creditsGranted,
      balance: record.balanceAfter,
      paymentSignature: record.paymentSignature,
      idempotent: false
    };
  });

  app.post("/v1/generations", async (request) => {
    const payload = generationSchema.parse(request.body);

    const existing = await app.store.getGenerationByIdempotency(payload.wallet, payload.idempotencyKey);
    if (existing) {
      return {
        generationId: existing.generationId,
        imageUri: existing.imageUri,
        prompt: existing.prompt,
        creditsRemaining: await app.store.getCredits(payload.wallet),
        model: existing.model,
        idempotent: true,
        nextStep: {
          uploadEndpoint: "/v1/assets/upload",
          mintEndpoint: "/v1/nfts/mint"
        }
      };
    }

    const imageUri = buildGeneratedImageUri(getRequestOrigin(request), payload.prompt);
    const generation = await app.store.spendCreditAndRecordGeneration({
      wallet: payload.wallet,
      idempotencyKey: payload.idempotencyKey,
      prompt: payload.prompt,
      imageUri,
      model: "google-nano-banana"
    });

    if (!generation) {
      app.writeAuditEvent({
        action: "generation_request",
        actorWallet: payload.wallet,
        route: "/v1/generations",
        status: "rejected",
        details: { reason: "insufficient_credits" }
      });
      throw new ApiError(402, "INSUFFICIENT_CREDITS", "Insufficient generation credits");
    }

    app.writeAuditEvent({
      action: "generation_request",
      actorWallet: payload.wallet,
      route: "/v1/generations",
      status: "success",
      details: {
        generationId: generation.generation.generationId,
        idempotencyKey: payload.idempotencyKey,
        model: generation.generation.model
      }
    });

    return {
      generationId: generation.generation.generationId,
      imageUri: generation.generation.imageUri,
      prompt: generation.generation.prompt,
      creditsRemaining: generation.creditsRemaining,
      model: generation.generation.model,
      idempotent: false,
      nextStep: {
        uploadEndpoint: "/v1/assets/upload",
        mintEndpoint: "/v1/nfts/mint"
      }
    };
  });

  app.get("/generated/:assetId.png", async (request) => {
    const params = generatedAssetSchema.parse(request.params);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#071b3e"/><stop offset="100%" stop-color="#00a789"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/><text x="64" y="490" fill="#e7f1ff" font-size="62" font-family="monospace">MoltNFT Generated</text><text x="64" y="560" fill="#e7f1ff" font-size="34" font-family="monospace">${params.assetId}</text></svg>`;

    return new Response(svg, {
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=31536000, immutable"
      }
    });
  });
}
