export type ChallengeRecord = {
  challengeId: string;
  agentId: string | null;
  verificationCode: string;
  claimText: string;
  ownerWallet: string;
  xHandle: string;
  xUserId: string;
  expiresAt: string;
  consumedAt: string | null;
};

export type AgentClaimRecord = {
  ownerWallet: string;
  xHandle: string;
  xUserId: string;
  verifiedPostUrl: string;
  verifiedAt: string;
  challengeId: string;
};

export type AgentAccountRecord = {
  agentId: string;
  agentName: string;
  slug: string;
  status: "active" | "suspended";
  claimCode: string;
  ownerWallet: string | null;
  xHandle: string | null;
  xUserId: string | null;
  verifiedPostUrl: string | null;
  verifiedAt: string | null;
  createdAt: string;
  claimedAt: string | null;
};

export type AgentRegistrationResult = {
  agent: AgentAccountRecord;
  apiKey: string;
};

export type AgentApiKeyAuthRecord = {
  agentId: string;
  agentName: string;
  status: "active" | "suspended";
  claimCode: string;
  allowedWallets: Set<string> | null;
};

export type GenerationRecord = {
  generationId: string;
  wallet: string;
  idempotencyKey: string;
  prompt: string;
  imageUri: string;
  model: string;
  createdAt: string;
};

export type CreditPurchaseRecord = {
  paymentSignature: string;
  wallet: string;
  usdcAmountRaw: string;
  creditsGranted: number;
  balanceAfter: number;
  createdAt: string;
};

export type UploadedAssetRecord = {
  uploadId: string;
  wallet: string;
  sourceUri: string;
  assetUri: string;
  contentType: string;
  generationId: string | null;
  assetDataBase64: string | null;
  createdAt: string;
};

export type AgentNftRecord = {
  nftMint: string;
  agentId: string;
  ownerWallet: string;
  creatorWallet: string;
  nftName: string;
  collectionName: string;
  imageUrl: string;
  metadataUri: string;
  royaltyBps: number;
  generationId: string | null;
  uploadId: string | null;
  status: "minted" | "listed" | "sold";
  mintedTxSignature: string;
  createdAt: string;
  updatedAt: string;
};

export type ListingBuyResult = {
  listing: PublicListingRecord;
  feeBreakdown: {
    platformFeeUsdcRaw: string;
    royaltyFeeUsdcRaw: string;
    sellerProceedsUsdcRaw: string;
  };
};

export type RateLimitCounter = {
  requestCount: number;
  windowStart: string;
};

export type PublicListingStatus = "active" | "sold" | "cancelled";

export type PublicListingRecord = {
  listingId: string;
  nftMint: string;
  nftName: string;
  collectionName: string;
  imageUrl: string;
  priceUsdcRaw: string;
  royaltyBps: number;
  sellerWallet: string;
  agentSlug: string;
  agentName: string;
  agentHandle: string;
  status: PublicListingStatus;
  txSignature: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicAgentRecord = {
  slug: string;
  agentName: string;
  xHandle: string;
  ownerWallet: string;
  bio: string;
  avatarUrl: string;
  verifiedAt: string | null;
  activeListings: number;
  totalVolumeUsdcRaw: string;
  createdAt: string;
};

export type PublicActivityRecord = {
  activityId: string;
  activityType: "listed" | "sold" | "cancelled" | "verified";
  listingId: string | null;
  nftMint: string | null;
  nftName: string;
  agentSlug: string;
  agentName: string;
  amountUsdcRaw: string | null;
  txSignature: string | null;
  createdAt: string;
};

export type PublicStatsRecord = {
  activeListings: number;
  totalAgents: number;
  sales24h: number;
  volume24hUsdcRaw: string;
  floorPriceUsdcRaw: string | null;
};

export type ListPublicListingsInput = {
  q?: string;
  status?: PublicListingStatus | "all";
  agentSlug?: string;
  sort?: "newest" | "price_asc" | "price_desc";
  page?: number;
  pageSize?: number;
};

export type ListPublicListingsResult = {
  items: PublicListingRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export interface Store {
  init(): Promise<void>;
  close(): Promise<void>;
  registerAgent(input: { agentName: string }): Promise<AgentRegistrationResult>;
  resolveAgentApiKey(apiKey: string): Promise<AgentApiKeyAuthRecord | undefined>;
  getAgentAccount(agentId: string): Promise<AgentAccountRecord | undefined>;
  markAgentClaimVerified(input: {
    agentId: string;
    ownerWallet: string;
    xHandle: string;
    xUserId: string;
    verifiedPostUrl: string;
    verifiedAt: string;
  }): Promise<AgentAccountRecord>;
  createChallenge(input: {
    agentId?: string | null;
    ownerWallet: string;
    xHandle: string;
    xUserId: string;
    ttlSeconds: number;
  }): Promise<ChallengeRecord>;
  getChallenge(challengeId: string): Promise<ChallengeRecord | undefined>;
  consumeChallenge(challengeId: string): Promise<boolean>;
  upsertAgentClaim(input: {
    ownerWallet: string;
    xHandle: string;
    xUserId: string;
    challengeId: string;
    verifiedPostUrl: string;
  }): Promise<AgentClaimRecord>;
  getCredits(wallet: string): Promise<number>;
  getPurchase(paymentSignature: string): Promise<CreditPurchaseRecord | undefined>;
  recordCreditPurchase(input: {
    paymentSignature: string;
    wallet: string;
    usdcAmountRaw: string;
    creditsGranted: number;
  }): Promise<CreditPurchaseRecord>;
  getGenerationByIdempotency(wallet: string, idempotencyKey: string): Promise<GenerationRecord | undefined>;
  spendCreditAndRecordGeneration(input: {
    wallet: string;
    idempotencyKey: string;
    prompt: string;
    imageUri: string;
    model: string;
  }): Promise<{ generation: GenerationRecord; creditsRemaining: number } | null>;
  createUploadedAsset(input: {
    uploadId?: string;
    wallet: string;
    sourceUri: string;
    assetUri: string;
    contentType: string;
    generationId?: string | null;
    assetDataBase64?: string | null;
  }): Promise<UploadedAssetRecord>;
  getUploadedAsset(uploadId: string): Promise<UploadedAssetRecord | undefined>;
  mintAgentNft(input: {
    agentId: string;
    wallet: string;
    nftMint: string;
    mintedTxSignature: string;
    creatorWallet?: string;
    nftName: string;
    collectionName: string;
    imageUrl: string;
    metadataUri?: string;
    royaltyBps: number;
    generationId?: string | null;
    uploadId?: string | null;
  }): Promise<AgentNftRecord>;
  getAgentNft(nftMint: string): Promise<AgentNftRecord | undefined>;
  createListingFromNft(input: {
    agentId: string;
    wallet: string;
    nftMint: string;
    priceUsdcRaw: string;
    txSignature: string;
  }): Promise<PublicListingRecord>;
  cancelListing(input: { listingId: string; wallet: string; txSignature: string }): Promise<PublicListingRecord | undefined>;
  buyListing(input: {
    listingId: string;
    buyerWallet: string;
    txSignature: string;
    platformFeeBps: number;
  }): Promise<ListingBuyResult | undefined>;
  consumeRateLimit(input: { rateKey: string; windowSeconds: number }): Promise<RateLimitCounter>;
  getPublicStats(): Promise<PublicStatsRecord>;
  listPublicListings(input: ListPublicListingsInput): Promise<ListPublicListingsResult>;
  getPublicListing(listingId: string): Promise<PublicListingRecord | undefined>;
  listPublicAgents(): Promise<PublicAgentRecord[]>;
  getPublicAgent(slug: string): Promise<PublicAgentRecord | undefined>;
  listPublicAgentListings(slug: string, limit: number): Promise<PublicListingRecord[]>;
  listPublicActivity(limit: number): Promise<PublicActivityRecord[]>;
}
