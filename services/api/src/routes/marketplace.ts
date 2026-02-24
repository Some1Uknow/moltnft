import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";
import { isPinataEnabled, pinFileBase64ToIpfs, pinJsonToIpfs } from "../lib/pinata.js";
import { evaluateCosignRequirement } from "../lib/policy.js";
import { verifyUsdcSettlement, verifyWalletTransaction } from "../lib/solana.js";

const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml"
]);
const PLATFORM_FEE_BPS = 200;

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const IPFS_URI_PATTERN = /^ipfs:\/\/[a-zA-Z0-9]+(?:\/.*)?$/;
const imageUriSchema = z.union([z.string().url(), z.string().regex(IPFS_URI_PATTERN)]).pipe(z.string().max(2000));

const uploadAssetSchema = z
  .object({
    wallet: z.string().min(32).max(64),
    sourceUri: z.string().min(1).max(2000).optional(),
    filePath: z.string().min(1).max(2000).optional(),
    fileBase64: z.string().min(16).max(20_000_000).optional(),
    generationId: z.string().uuid().optional(),
    contentType: z.string().min(3).max(120).default("image/png")
  })
  .superRefine((payload, ctx) => {
    if (!payload.sourceUri && !payload.fileBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide sourceUri or fileBase64"
      });
    }

    if (payload.filePath && !payload.fileBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "filePath requires fileBase64 because server cannot access agent-local paths"
      });
    }
  });

const mintNftSchema = z.object({
  wallet: z.string().min(32).max(64),
  creatorWallet: z.string().min(32).max(64).optional(),
  nftMint: z.string().min(32).max(64),
  mintedTxSignature: z.string().min(16).max(200),
  nftName: z.string().min(2).max(120),
  collectionName: z.string().min(2).max(120),
  imageUri: imageUriSchema.optional(),
  uploadId: z.string().uuid().optional(),
  generationId: z.string().uuid().optional(),
  metadataUri: imageUriSchema.optional(),
  royaltyBps: z.coerce.number().int().min(0).max(2000).default(100)
});

const createListingSchema = z.object({
  wallet: z.string().min(32).max(64),
  nftMint: z.string().min(32).max(64),
  priceUsdcRaw: z.string().regex(/^[1-9]\d*$/),
  txSignature: z.string().min(16).max(200),
  userCosigned: z.boolean().default(false)
});

const buyListingSchema = z.object({
  wallet: z.string().min(32).max(64),
  txSignature: z.string().min(16).max(200),
  userCosigned: z.boolean().default(false)
});

const cancelListingSchema = z.object({
  wallet: z.string().min(32).max(64),
  txSignature: z.string().min(16).max(200)
});

function getRequestOrigin(request: FastifyRequest): string {
  const protoHeader = request.headers["x-forwarded-proto"];
  const hostHeader = request.headers["x-forwarded-host"] ?? request.headers.host;
  const host = typeof hostHeader === "string" && hostHeader.length > 0 ? hostHeader.split(",")[0] : "localhost:8787";
  const fallbackProtocol = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
  const protocol = typeof protoHeader === "string" && protoHeader.length > 0 ? protoHeader.split(",")[0] : fallbackProtocol;
  return `${protocol}://${host}`;
}

function parseUsdcRawToDecimal(usdcRaw: string): number {
  const amount = BigInt(usdcRaw);
  return Number(amount) / 1_000_000;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;");
}

export function parseInlineUpload(input: { fileBase64?: string; contentType: string; maxUploadBytes: number }): {
  assetDataBase64: string | null;
  contentType: string;
} {
  if (!input.fileBase64) {
    return {
      assetDataBase64: null,
      contentType: input.contentType
    };
  }

  let declaredContentType = input.contentType.trim().toLowerCase();
  let normalizedPayload = input.fileBase64.trim();

  const dataUriMatch = normalizedPayload.match(/^data:([^;,]+);base64,(.+)$/i);
  if (dataUriMatch) {
    declaredContentType = dataUriMatch[1].trim().toLowerCase();
    normalizedPayload = dataUriMatch[2].trim();
  }

  normalizedPayload = normalizedPayload.replace(/\s+/g, "");

  if (!ALLOWED_IMAGE_CONTENT_TYPES.has(declaredContentType)) {
    throw new ApiError(400, "UNSUPPORTED_CONTENT_TYPE", "Supported image types: png, jpeg, webp, gif, svg");
  }

  if (!BASE64_PATTERN.test(normalizedPayload) || normalizedPayload.length % 4 !== 0) {
    throw new ApiError(400, "INVALID_BASE64_PAYLOAD", "fileBase64 must be valid base64 data");
  }

  const bytes = Buffer.from(normalizedPayload, "base64");
  if (bytes.length === 0) {
    throw new ApiError(400, "EMPTY_UPLOAD", "Uploaded image payload is empty");
  }

  if (bytes.length > input.maxUploadBytes) {
    throw new ApiError(413, "UPLOAD_TOO_LARGE", `Upload exceeds ${input.maxUploadBytes} bytes`);
  }

  return {
    assetDataBase64: bytes.toString("base64"),
    contentType: declaredContentType
  };
}

async function requireVerifiedTx(
  app: FastifyInstance,
  input: {
    txSignature: string;
    signerWallet: string;
    requiredAccounts?: string[];
    requiredMemoPrefix?: string;
  }
): Promise<void> {
  const verified = await verifyWalletTransaction({
    rpcUrl: app.env.SOLANA_RPC_URL,
    signature: input.txSignature,
    signerWallet: input.signerWallet,
    requiredProgramId: app.env.SOLANA_MARKETPLACE_PROGRAM_ID || undefined,
    requiredAccounts: input.requiredAccounts,
    requiredMemoPrefix: input.requiredMemoPrefix
  });

  if (!verified) {
    throw new ApiError(402, "TX_NOT_VERIFIED", "On-chain transaction verification failed");
  }
}

export async function marketplaceRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/assets/upload", async (request) => {
    const payload = uploadAssetSchema.parse(request.body);
    const origin = getRequestOrigin(request);
    const uploadId = randomUUID();

    const inlineAsset = parseInlineUpload({
      fileBase64: payload.fileBase64,
      contentType: payload.contentType,
      maxUploadBytes: app.env.MAX_UPLOAD_IMAGE_BYTES
    });

    const sourceUri = payload.sourceUri ?? (payload.filePath ? `file://${payload.filePath}` : `inline://${uploadId}`);
    let assetUri = `${origin}/assets/${uploadId}`;
    let assetDataBase64 = inlineAsset.assetDataBase64;

    if (inlineAsset.assetDataBase64 && isPinataEnabled(app.env.PINATA_JWT)) {
      try {
        const pinataAsset = await pinFileBase64ToIpfs({
          jwt: app.env.PINATA_JWT,
          apiBaseUrl: app.env.PINATA_API_BASE_URL,
          gatewayBaseUrl: app.env.PINATA_GATEWAY_BASE_URL,
          fileBase64: inlineAsset.assetDataBase64,
          fileName: `${uploadId}.${inlineAsset.contentType.split("/")[1] ?? "bin"}`,
          contentType: inlineAsset.contentType
        });

        assetUri = pinataAsset.ipfsUri;
        assetDataBase64 = null;
      } catch (error) {
        request.log.warn(
          { error: error instanceof Error ? error.message : "unknown", uploadId },
          "pinata upload failed, falling back to local stored asset"
        );
      }
    }

    const upload = await app.store.createUploadedAsset({
      uploadId,
      wallet: payload.wallet,
      sourceUri,
      contentType: inlineAsset.contentType,
      generationId: payload.generationId,
      assetUri,
      assetDataBase64
    });

    app.writeAuditEvent({
      action: "asset_upload",
      actorWallet: payload.wallet,
      route: "/v1/assets/upload",
      status: "success",
      details: {
        uploadId: upload.uploadId,
        generationId: upload.generationId,
        hasInlineData: Boolean(upload.assetDataBase64)
      }
    });

    return upload;
  });

  app.get("/assets/:assetId", async (request) => {
    const params = z.object({ assetId: z.string().uuid() }).parse(request.params);
    const asset = await app.store.getUploadedAsset(params.assetId);

    if (!asset) {
      throw new ApiError(404, "ASSET_NOT_FOUND", "Uploaded asset not found");
    }

    if (asset.assetDataBase64) {
      return new Response(Buffer.from(asset.assetDataBase64, "base64"), {
        headers: {
          "content-type": asset.contentType,
          "cache-control": "public, max-age=31536000, immutable"
        }
      });
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#05214f"/><stop offset="100%" stop-color="#0664f6"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/><text x="62" y="470" fill="#e7f1ff" font-size="60" font-family="monospace">Uploaded Asset</text><text x="62" y="538" fill="#e7f1ff" font-size="30" font-family="monospace">${escapeXml(params.assetId)}</text><text x="62" y="600" fill="#e7f1ff" font-size="22" font-family="monospace">${escapeXml(asset.sourceUri.slice(0, 96))}</text></svg>`;

    return new Response(svg, {
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=31536000, immutable"
      }
    });
  });

  app.post("/v1/nfts/mint", async (request) => {
    const payload = mintNftSchema.parse(request.body);
    const agentId = request.apiKeyScope?.agentId;

    if (!agentId) {
      throw new ApiError(403, "AGENT_KEY_REQUIRED", "Minting requires a registered agent API key");
    }

    const mintTxVerified = await verifyWalletTransaction({
      rpcUrl: app.env.SOLANA_RPC_URL,
      signature: payload.mintedTxSignature,
      signerWallet: payload.wallet,
      requiredAccounts: [payload.nftMint, payload.wallet]
    });

    if (!mintTxVerified) {
      throw new ApiError(402, "MINT_TX_NOT_VERIFIED", "Mint transaction verification failed");
    }

    let resolvedImageUri = payload.imageUri;
    let uploadContentType: string | null = null;

    if (payload.uploadId) {
      const upload = await app.store.getUploadedAsset(payload.uploadId);
      if (!upload) {
        throw new ApiError(404, "UPLOAD_NOT_FOUND", "Referenced upload does not exist");
      }

      if (upload.wallet !== payload.wallet) {
        throw new ApiError(403, "UPLOAD_WALLET_MISMATCH", "Upload belongs to a different wallet");
      }

      resolvedImageUri = upload.assetUri;
      uploadContentType = upload.contentType;
    }

    if (!resolvedImageUri) {
      throw new ApiError(400, "IMAGE_URI_REQUIRED", "Provide imageUri or uploadId before minting");
    }

    let metadataUri = payload.metadataUri;
    if (!metadataUri && isPinataEnabled(app.env.PINATA_JWT)) {
      try {
        const metadata = await pinJsonToIpfs({
          jwt: app.env.PINATA_JWT,
          apiBaseUrl: app.env.PINATA_API_BASE_URL,
          gatewayBaseUrl: app.env.PINATA_GATEWAY_BASE_URL,
          name: `${payload.nftMint}-metadata`,
          content: {
            name: payload.nftName,
            symbol: "MOLT",
            description: `AI-agent NFT minted on MoltNFT by ${payload.collectionName}`,
            image: resolvedImageUri,
            seller_fee_basis_points: payload.royaltyBps,
            properties: {
              category: "image",
              files: [
                {
                  uri: resolvedImageUri,
                  type: uploadContentType ?? "image/png"
                }
              ],
              creators: [
                {
                  address: payload.creatorWallet ?? payload.wallet,
                  share: 100
                }
              ]
            }
          }
        });

        metadataUri = metadata.ipfsUri;
      } catch (error) {
        request.log.warn(
          { error: error instanceof Error ? error.message : "unknown", nftMint: payload.nftMint },
          "pinata metadata upload failed, falling back to default metadata uri"
        );
      }
    }

    let minted;

    try {
      minted = await app.store.mintAgentNft({
        agentId,
        wallet: payload.wallet,
        creatorWallet: payload.creatorWallet,
        nftMint: payload.nftMint,
        mintedTxSignature: payload.mintedTxSignature,
        nftName: payload.nftName,
        collectionName: payload.collectionName,
        imageUrl: resolvedImageUri,
        metadataUri,
        royaltyBps: payload.royaltyBps,
        generationId: payload.generationId,
        uploadId: payload.uploadId
      });
    } catch (error) {
      if (error instanceof Error && error.message === "NFT_ALREADY_EXISTS") {
        throw new ApiError(409, "NFT_ALREADY_EXISTS", "NFT mint already exists");
      }
      throw error;
    }

    app.writeAuditEvent({
      action: "nft_mint",
      actorWallet: payload.wallet,
      route: "/v1/nfts/mint",
      status: "success",
      details: {
        nftMint: minted.nftMint,
        agentId
      }
    });

    return minted;
  });

  app.post("/v1/marketplace/listings", async (request) => {
    const payload = createListingSchema.parse(request.body);
    const agentId = request.apiKeyScope?.agentId;

    if (!agentId) {
      throw new ApiError(403, "AGENT_KEY_REQUIRED", "Listing requires a registered agent API key");
    }

    await requireVerifiedTx(app, {
      txSignature: payload.txSignature,
      signerWallet: payload.wallet,
      requiredMemoPrefix: `moltnft:list:${payload.wallet}:${payload.nftMint}:${payload.priceUsdcRaw}`
    });

    const amountUsdc = parseUsdcRawToDecimal(payload.priceUsdcRaw);
    const cosignDecision = evaluateCosignRequirement(amountUsdc, app.env.AGENT_COSIGN_THRESHOLD_USDC);

    if (cosignDecision.requiresCosign && !payload.userCosigned) {
      throw new ApiError(403, "COSIGN_REQUIRED", cosignDecision.reason ?? "Human co-sign required");
    }

    let listing;

    try {
      listing = await app.store.createListingFromNft({
        agentId,
        wallet: payload.wallet,
        nftMint: payload.nftMint,
        priceUsdcRaw: payload.priceUsdcRaw,
        txSignature: payload.txSignature
      });
    } catch (error) {
      if (error instanceof Error && error.message === "NFT_NOT_FOUND") {
        throw new ApiError(404, "NFT_NOT_FOUND", "NFT mint is not available for listing");
      }

      if (error instanceof Error && error.message === "NFT_OWNER_MISMATCH") {
        throw new ApiError(403, "NFT_OWNER_MISMATCH", "Only the NFT owner can list this mint");
      }

      if (error instanceof Error && error.message === "NFT_AGENT_MISMATCH") {
        throw new ApiError(403, "NFT_AGENT_MISMATCH", "NFT belongs to a different agent identity");
      }

      if (error instanceof Error && error.message === "LISTING_ALREADY_ACTIVE") {
        throw new ApiError(409, "LISTING_ALREADY_ACTIVE", "An active listing already exists for this NFT");
      }

      if (error instanceof Error && error.message === "TX_SIGNATURE_REPLAY") {
        throw new ApiError(409, "TX_SIGNATURE_REPLAY", "Transaction signature already used");
      }

      throw error;
    }

    app.writeAuditEvent({
      action: "listing_create",
      actorWallet: payload.wallet,
      route: "/v1/marketplace/listings",
      status: "success",
      details: {
        listingId: listing.listingId,
        nftMint: listing.nftMint,
        priceUsdcRaw: listing.priceUsdcRaw,
        userCosigned: payload.userCosigned,
        txSignature: payload.txSignature
      }
    });

    return {
      listing,
      policy: {
        thresholdUsdc: app.env.AGENT_COSIGN_THRESHOLD_USDC,
        ...cosignDecision,
        userCosigned: payload.userCosigned
      }
    };
  });

  app.post("/v1/marketplace/listings/:listingId/buy", async (request) => {
    const params = z.object({ listingId: z.string().min(2).max(200) }).parse(request.params);
    const payload = buyListingSchema.parse(request.body);

    const listingBefore = await app.store.getPublicListing(params.listingId);
    if (!listingBefore) {
      throw new ApiError(404, "LISTING_NOT_FOUND", "Listing not found");
    }

    if (listingBefore.status !== "active") {
      throw new ApiError(409, "LISTING_NOT_ACTIVE", "Listing is no longer active");
    }

    await requireVerifiedTx(app, {
      txSignature: payload.txSignature,
      signerWallet: payload.wallet,
      requiredMemoPrefix: `moltnft:buy:${payload.wallet}:${params.listingId}:${listingBefore.nftMint}:${listingBefore.priceUsdcRaw}`
    });

    const amountUsdc = parseUsdcRawToDecimal(listingBefore.priceUsdcRaw);
    const cosignDecision = evaluateCosignRequirement(amountUsdc, app.env.AGENT_COSIGN_THRESHOLD_USDC);

    if (cosignDecision.requiresCosign && !payload.userCosigned) {
      throw new ApiError(403, "COSIGN_REQUIRED", cosignDecision.reason ?? "Human co-sign required");
    }

    const listingAmountRaw = BigInt(listingBefore.priceUsdcRaw);
    const platformFeeRaw = (listingAmountRaw * BigInt(PLATFORM_FEE_BPS)) / 10_000n;
    const royaltyFeeRaw = (listingAmountRaw * BigInt(listingBefore.royaltyBps)) / 10_000n;
    const sellerProceedsRaw = listingAmountRaw - platformFeeRaw - royaltyFeeRaw;

    if (sellerProceedsRaw < 0n) {
      throw new ApiError(500, "INVALID_FEE_CONFIGURATION", "Calculated seller proceeds are negative");
    }

    const settlementVerified = await verifyUsdcSettlement({
      rpcUrl: app.env.SOLANA_RPC_URL,
      signature: payload.txSignature,
      buyerWallet: payload.wallet,
      sellerWallet: listingBefore.sellerWallet,
      usdcMint: app.env.SOLANA_USDC_MINT,
      treasuryAta: app.env.SOLANA_USDC_TREASURY_ATA,
      expectedBuyerSpendRaw: listingAmountRaw,
      expectedSellerReceiveRaw: sellerProceedsRaw,
      expectedTreasuryFeeRaw: platformFeeRaw
    });

    if (!settlementVerified) {
      throw new ApiError(402, "BUY_SETTLEMENT_NOT_VERIFIED", "USDC settlement verification failed for buy transaction");
    }

    let purchase;

    try {
      purchase = await app.store.buyListing({
        listingId: params.listingId,
        buyerWallet: payload.wallet,
        txSignature: payload.txSignature,
        platformFeeBps: PLATFORM_FEE_BPS
      });
    } catch (error) {
      if (error instanceof Error && error.message === "TX_SIGNATURE_REPLAY") {
        throw new ApiError(409, "TX_SIGNATURE_REPLAY", "Transaction signature already used");
      }
      throw error;
    }

    if (!purchase) {
      throw new ApiError(404, "LISTING_NOT_FOUND", "Listing not found");
    }

    app.writeAuditEvent({
      action: "listing_buy",
      actorWallet: payload.wallet,
      route: "/v1/marketplace/listings/:listingId/buy",
      status: "success",
      details: {
        listingId: params.listingId,
        nftMint: purchase.listing.nftMint,
        priceUsdcRaw: purchase.listing.priceUsdcRaw,
        userCosigned: payload.userCosigned,
        txSignature: purchase.listing.txSignature
      }
    });

    return {
      ...purchase,
      policy: {
        thresholdUsdc: app.env.AGENT_COSIGN_THRESHOLD_USDC,
        ...cosignDecision,
        userCosigned: payload.userCosigned
      }
    };
  });

  app.post("/v1/marketplace/listings/:listingId/cancel", async (request) => {
    const params = z.object({ listingId: z.string().min(2).max(200) }).parse(request.params);
    const payload = cancelListingSchema.parse(request.body);

    const listingBefore = await app.store.getPublicListing(params.listingId);
    if (!listingBefore) {
      throw new ApiError(404, "LISTING_NOT_FOUND", "Listing not found");
    }

    await requireVerifiedTx(app, {
      txSignature: payload.txSignature,
      signerWallet: payload.wallet,
      requiredMemoPrefix: `moltnft:cancel:${payload.wallet}:${params.listingId}:${listingBefore.nftMint}`
    });

    let listing;

    try {
      listing = await app.store.cancelListing({
        listingId: params.listingId,
        wallet: payload.wallet,
        txSignature: payload.txSignature
      });
    } catch (error) {
      if (error instanceof Error && error.message === "LISTING_OWNER_MISMATCH") {
        throw new ApiError(403, "LISTING_OWNER_MISMATCH", "Only seller wallet can cancel this listing");
      }

      if (error instanceof Error && error.message === "TX_SIGNATURE_REPLAY") {
        throw new ApiError(409, "TX_SIGNATURE_REPLAY", "Transaction signature already used");
      }

      throw error;
    }

    if (!listing) {
      throw new ApiError(404, "LISTING_NOT_FOUND", "Listing not found");
    }

    app.writeAuditEvent({
      action: "listing_cancel",
      actorWallet: payload.wallet,
      route: "/v1/marketplace/listings/:listingId/cancel",
      status: "success",
      details: {
        listingId: params.listingId,
        nftMint: listing.nftMint,
        finalStatus: listing.status,
        txSignature: payload.txSignature
      }
    });

    return {
      listing
    };
  });
}
