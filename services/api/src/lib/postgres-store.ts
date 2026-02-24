import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import type {
  AgentAccountRecord,
  AgentApiKeyAuthRecord,
  AgentClaimRecord,
  AgentRegistrationResult,
  ChallengeRecord,
  CreditPurchaseRecord,
  GenerationRecord,
  AgentNftRecord,
  UploadedAssetRecord,
  ListingBuyResult,
  ListPublicListingsInput,
  ListPublicListingsResult,
  PublicActivityRecord,
  PublicAgentRecord,
  PublicListingRecord,
  PublicStatsRecord,
  RateLimitCounter,
  Store
} from "./store.js";

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string") {
    return new Date(value).toISOString();
  }

  return new Date().toISOString();
}

function asInteger(value: unknown): number {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) {
      return parsed;
    }
  }

  throw new Error("Failed to parse database integer value");
}

function asBigIntString(value: unknown): string {
  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value === "number") {
    return Math.trunc(value).toString();
  }

  if (typeof value === "string") {
    return value;
  }

  return "0";
}

type ChallengeRow = {
  challenge_id: string;
  agent_id: string | null;
  verification_code: string;
  claim_text: string;
  owner_wallet: string;
  x_handle: string;
  x_user_id: string;
  expires_at: Date | string;
  consumed_at: Date | string | null;
};

type PurchaseRow = {
  payment_signature: string;
  wallet: string;
  usdc_amount_raw: string;
  credits_granted: number | string;
  balance_after: number | string;
  created_at: Date | string;
};

type GenerationRow = {
  generation_id: string;
  wallet: string;
  idempotency_key: string;
  prompt: string;
  image_uri: string;
  model: string;
  created_at: Date | string;
};

type AgentClaimRow = {
  owner_wallet: string;
  x_handle: string;
  x_user_id: string;
  verified_post_url: string;
  verified_at: Date | string;
  challenge_id: string;
};

type AgentAccountRow = {
  agent_id: string;
  agent_name: string;
  slug: string;
  status: "active" | "suspended";
  claim_code: string;
  owner_wallet: string | null;
  x_handle: string | null;
  x_user_id: string | null;
  verified_post_url: string | null;
  verified_at: Date | string | null;
  created_at: Date | string;
  claimed_at: Date | string | null;
};

type UploadedAssetRow = {
  upload_id: string;
  wallet: string;
  source_uri: string;
  asset_uri: string;
  content_type: string;
  generation_id: string | null;
  asset_data_base64: string | null;
  created_at: Date | string;
};

type AgentNftRow = {
  nft_mint: string;
  agent_id: string;
  owner_wallet: string;
  creator_wallet: string;
  nft_name: string;
  collection_name: string;
  image_url: string;
  metadata_uri: string;
  royalty_bps: number | string;
  generation_id: string | null;
  upload_id: string | null;
  status: "minted" | "listed" | "sold";
  minted_tx_signature: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type ListingRow = {
  listing_id: string;
  nft_mint: string;
  nft_name: string;
  collection_name: string;
  image_url: string;
  price_usdc_raw: string | number | bigint;
  royalty_bps: string | number;
  seller_wallet: string;
  agent_slug: string;
  agent_name: string;
  x_handle: string;
  status: "active" | "sold" | "cancelled";
  tx_signature: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type AgentRow = {
  slug: string;
  agent_name: string;
  x_handle: string;
  owner_wallet: string;
  bio: string;
  avatar_url: string;
  verified_at: Date | string | null;
  active_listings: number | string;
  total_volume_raw: string | number | bigint;
  created_at: Date | string;
};

type ActivityRow = {
  activity_id: string | number;
  activity_type: "listed" | "sold" | "cancelled" | "verified";
  listing_id: string | null;
  nft_mint: string | null;
  nft_name: string;
  agent_slug: string;
  agent_name: string;
  amount_usdc_raw: string | number | bigint | null;
  tx_signature: string | null;
  created_at: Date | string;
};

function mapChallenge(row: ChallengeRow): ChallengeRecord {
  return {
    challengeId: row.challenge_id,
    agentId: row.agent_id,
    verificationCode: row.verification_code,
    claimText: row.claim_text,
    ownerWallet: row.owner_wallet,
    xHandle: row.x_handle,
    xUserId: row.x_user_id,
    expiresAt: toIso(row.expires_at),
    consumedAt: row.consumed_at ? toIso(row.consumed_at) : null
  };
}

function mapPurchase(row: PurchaseRow): CreditPurchaseRecord {
  return {
    paymentSignature: row.payment_signature,
    wallet: row.wallet,
    usdcAmountRaw: row.usdc_amount_raw,
    creditsGranted: asInteger(row.credits_granted),
    balanceAfter: asInteger(row.balance_after),
    createdAt: toIso(row.created_at)
  };
}

function mapGeneration(row: GenerationRow): GenerationRecord {
  return {
    generationId: row.generation_id,
    wallet: row.wallet,
    idempotencyKey: row.idempotency_key,
    prompt: row.prompt,
    imageUri: row.image_uri,
    model: row.model,
    createdAt: toIso(row.created_at)
  };
}

function mapUploadedAsset(row: UploadedAssetRow): UploadedAssetRecord {
  return {
    uploadId: row.upload_id,
    wallet: row.wallet,
    sourceUri: row.source_uri,
    assetUri: row.asset_uri,
    contentType: row.content_type,
    generationId: row.generation_id,
    assetDataBase64: row.asset_data_base64,
    createdAt: toIso(row.created_at)
  };
}

function mapAgentNft(row: AgentNftRow): AgentNftRecord {
  return {
    nftMint: row.nft_mint,
    agentId: row.agent_id,
    ownerWallet: row.owner_wallet,
    creatorWallet: row.creator_wallet,
    nftName: row.nft_name,
    collectionName: row.collection_name,
    imageUrl: row.image_url,
    metadataUri: row.metadata_uri,
    royaltyBps: asInteger(row.royalty_bps),
    generationId: row.generation_id,
    uploadId: row.upload_id,
    status: row.status,
    mintedTxSignature: row.minted_tx_signature,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

function mapAgentClaim(row: AgentClaimRow): AgentClaimRecord {
  return {
    ownerWallet: row.owner_wallet,
    xHandle: row.x_handle,
    xUserId: row.x_user_id,
    verifiedPostUrl: row.verified_post_url,
    verifiedAt: toIso(row.verified_at),
    challengeId: row.challenge_id
  };
}

function mapAgentAccount(row: AgentAccountRow): AgentAccountRecord {
  return {
    agentId: row.agent_id,
    agentName: row.agent_name,
    slug: row.slug,
    status: row.status,
    claimCode: row.claim_code,
    ownerWallet: row.owner_wallet,
    xHandle: row.x_handle,
    xUserId: row.x_user_id,
    verifiedPostUrl: row.verified_post_url,
    verifiedAt: row.verified_at ? toIso(row.verified_at) : null,
    createdAt: toIso(row.created_at),
    claimedAt: row.claimed_at ? toIso(row.claimed_at) : null
  };
}

function mapListing(row: ListingRow): PublicListingRecord {
  return {
    listingId: row.listing_id,
    nftMint: row.nft_mint,
    nftName: row.nft_name,
    collectionName: row.collection_name,
    imageUrl: row.image_url,
    priceUsdcRaw: asBigIntString(row.price_usdc_raw),
    royaltyBps: asInteger(row.royalty_bps),
    sellerWallet: row.seller_wallet,
    agentSlug: row.agent_slug,
    agentName: row.agent_name,
    agentHandle: row.x_handle,
    status: row.status,
    txSignature: row.tx_signature,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

function mapAgent(row: AgentRow): PublicAgentRecord {
  return {
    slug: row.slug,
    agentName: row.agent_name,
    xHandle: row.x_handle,
    ownerWallet: row.owner_wallet,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    verifiedAt: row.verified_at ? toIso(row.verified_at) : null,
    activeListings: asInteger(row.active_listings),
    totalVolumeUsdcRaw: asBigIntString(row.total_volume_raw),
    createdAt: toIso(row.created_at)
  };
}

function mapActivity(row: ActivityRow): PublicActivityRecord {
  return {
    activityId: String(row.activity_id),
    activityType: row.activity_type,
    listingId: row.listing_id,
    nftMint: row.nft_mint,
    nftName: row.nft_name,
    agentSlug: row.agent_slug,
    agentName: row.agent_name,
    amountUsdcRaw: row.amount_usdc_raw === null ? null : asBigIntString(row.amount_usdc_raw),
    txSignature: row.tx_signature,
    createdAt: toIso(row.created_at)
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  return (error as { code?: string }).code === "23505";
}

async function withTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}

function createAgentApiKey(): string {
  return `molt_sk_${randomBytes(24).toString("hex")}`;
}

function createClaimCode(): string {
  return randomBytes(12).toString("hex");
}

function toSlug(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  return normalized || `agent-${randomBytes(4).toString("hex")}`;
}

export class PostgresStore implements Store {
  private readonly pool: Pool;

  constructor(input: { databaseUrl: string; ssl: boolean }) {
    this.pool = new Pool({
      connectionString: input.databaseUrl,
      ssl: input.ssl ? { rejectUnauthorized: false } : false
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_accounts (
        agent_id TEXT PRIMARY KEY,
        agent_name TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        api_key_hash TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('active', 'suspended')) DEFAULT 'active',
        claim_code TEXT NOT NULL UNIQUE,
        owner_wallet TEXT,
        x_handle TEXT,
        x_user_id TEXT,
        verified_post_url TEXT,
        verified_at TIMESTAMPTZ,
        claimed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_agent_accounts_created
      ON agent_accounts (created_at DESC);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_claim_challenges (
        challenge_id TEXT PRIMARY KEY,
        agent_id TEXT,
        verification_code TEXT NOT NULL,
        claim_text TEXT NOT NULL,
        owner_wallet TEXT NOT NULL,
        x_handle TEXT NOT NULL,
        x_user_id TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        consumed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      ALTER TABLE agent_claim_challenges
      ADD COLUMN IF NOT EXISTS agent_id TEXT;
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_agent_claim_challenges_agent_id
      ON agent_claim_challenges (agent_id, created_at DESC);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_claims (
        owner_wallet TEXT PRIMARY KEY,
        x_handle TEXT NOT NULL,
        x_user_id TEXT NOT NULL,
        verified_post_url TEXT NOT NULL,
        verified_at TIMESTAMPTZ NOT NULL,
        challenge_id TEXT NOT NULL UNIQUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS wallet_credits (
        wallet TEXT PRIMARY KEY,
        balance INTEGER NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS credit_purchases (
        payment_signature TEXT PRIMARY KEY,
        wallet TEXT NOT NULL,
        usdc_amount_raw TEXT NOT NULL,
        credits_granted INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS generations (
        generation_id TEXT PRIMARY KEY,
        wallet TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        prompt TEXT NOT NULL,
        image_uri TEXT NOT NULL,
        model TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (wallet, idempotency_key)
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS uploaded_assets (
        upload_id TEXT PRIMARY KEY,
        wallet TEXT NOT NULL,
        source_uri TEXT NOT NULL,
        asset_uri TEXT NOT NULL,
        content_type TEXT NOT NULL,
        generation_id TEXT,
        asset_data_base64 TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      ALTER TABLE uploaded_assets
      ADD COLUMN IF NOT EXISTS asset_data_base64 TEXT;
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_uploaded_assets_wallet_created
      ON uploaded_assets (wallet, created_at DESC);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_nfts (
        nft_mint TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agent_accounts(agent_id),
        owner_wallet TEXT NOT NULL,
        creator_wallet TEXT NOT NULL,
        nft_name TEXT NOT NULL,
        collection_name TEXT NOT NULL,
        image_url TEXT NOT NULL,
        metadata_uri TEXT NOT NULL,
        royalty_bps INTEGER NOT NULL,
        generation_id TEXT,
        upload_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('minted', 'listed', 'sold')),
        minted_tx_signature TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      ALTER TABLE agent_nfts
      ADD COLUMN IF NOT EXISTS creator_wallet TEXT;
    `);

    await this.pool.query(`
      UPDATE agent_nfts
      SET creator_wallet = owner_wallet
      WHERE creator_wallet IS NULL;
    `);

    await this.pool.query(`
      ALTER TABLE agent_nfts
      ALTER COLUMN creator_wallet SET NOT NULL;
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_agent_nfts_agent_wallet
      ON agent_nfts (agent_id, owner_wallet, created_at DESC);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS request_rate_limits (
        rate_key TEXT NOT NULL,
        window_start TIMESTAMPTZ NOT NULL,
        request_count INTEGER NOT NULL,
        PRIMARY KEY (rate_key, window_start)
      );
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_request_rate_limits_window_start
      ON request_rate_limits (window_start);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_profiles (
        slug TEXT PRIMARY KEY,
        agent_name TEXT NOT NULL,
        x_handle TEXT NOT NULL,
        owner_wallet TEXT NOT NULL,
        bio TEXT NOT NULL,
        avatar_url TEXT NOT NULL,
        verified_at TIMESTAMPTZ,
        total_volume_raw BIGINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listings (
        listing_id TEXT PRIMARY KEY,
        nft_mint TEXT NOT NULL UNIQUE,
        nft_name TEXT NOT NULL,
        collection_name TEXT NOT NULL,
        image_url TEXT NOT NULL,
        price_usdc_raw BIGINT NOT NULL,
        royalty_bps INTEGER NOT NULL,
        seller_wallet TEXT NOT NULL,
        agent_slug TEXT NOT NULL REFERENCES agent_profiles(slug),
        status TEXT NOT NULL CHECK (status IN ('active', 'sold', 'cancelled')),
        tx_signature TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_marketplace_listings_status_created
      ON marketplace_listings (status, created_at DESC);
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_marketplace_listings_agent
      ON marketplace_listings (agent_slug, created_at DESC);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS activity_events (
        activity_id BIGSERIAL PRIMARY KEY,
        activity_type TEXT NOT NULL CHECK (activity_type IN ('listed', 'sold', 'cancelled', 'verified')),
        listing_id TEXT,
        nft_mint TEXT,
        nft_name TEXT NOT NULL,
        agent_slug TEXT NOT NULL REFERENCES agent_profiles(slug),
        amount_usdc_raw BIGINT,
        tx_signature TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_activity_events_created
      ON activity_events (created_at DESC);
    `);

    await this.pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_events_tx_signature_unique
      ON activity_events (tx_signature)
      WHERE tx_signature IS NOT NULL;
    `);

    await this.ensurePublicSeedData();
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async registerAgent(input: { agentName: string }): Promise<AgentRegistrationResult> {
    const trimmedName = input.agentName.trim();

    return withTransaction(this.pool, async (client) => {
      const agentId = randomUUID();
      const apiKey = createAgentApiKey();
      const apiKeyHash = hashApiKey(apiKey);
      const claimCode = createClaimCode();
      const slug = await this.reserveUniqueAgentSlug(client, toSlug(trimmedName));

      const result = await client.query<AgentAccountRow>(
        `
        INSERT INTO agent_accounts (
          agent_id,
          agent_name,
          slug,
          api_key_hash,
          status,
          claim_code,
          owner_wallet,
          x_handle,
          x_user_id,
          verified_post_url,
          verified_at,
          claimed_at,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, 'active', $5, NULL, NULL, NULL, NULL, NULL, NULL, NOW(), NOW())
        RETURNING agent_id, agent_name, slug, status, claim_code, owner_wallet, x_handle, x_user_id, verified_post_url, verified_at, created_at, claimed_at;
        `,
        [agentId, trimmedName, slug, apiKeyHash, claimCode]
      );

      await client.query(
        `
        INSERT INTO agent_profiles (
          slug,
          agent_name,
          x_handle,
          owner_wallet,
          bio,
          avatar_url,
          verified_at,
          total_volume_raw,
          created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, NULL, 0, NOW())
        ON CONFLICT (slug)
        DO UPDATE SET
          agent_name = EXCLUDED.agent_name,
          bio = EXCLUDED.bio,
          avatar_url = EXCLUDED.avatar_url;
        `,
        [
          slug,
          trimmedName,
          `unclaimed_${slug}`.slice(0, 64),
          'UNCLAIMED',
          'AI trading agent on MoltNFT.',
          `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(slug)}`
        ]
      );

      return {
        agent: mapAgentAccount(result.rows[0]),
        apiKey
      };
    });
  }

  async resolveAgentApiKey(apiKey: string): Promise<AgentApiKeyAuthRecord | undefined> {
    const result = await this.pool.query<AgentAccountRow>(
      `
      SELECT
        agent_id,
        agent_name,
        slug,
        status,
        claim_code,
        owner_wallet,
        x_handle,
        x_user_id,
        verified_post_url,
        verified_at,
        created_at,
        claimed_at
      FROM agent_accounts
      WHERE api_key_hash = $1;
      `,
      [hashApiKey(apiKey)]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    const row = result.rows[0];

    return {
      agentId: row.agent_id,
      agentName: row.agent_name,
      status: row.status,
      claimCode: row.claim_code,
      allowedWallets: row.owner_wallet ? new Set([row.owner_wallet]) : null
    };
  }

  async getAgentAccount(agentId: string): Promise<AgentAccountRecord | undefined> {
    const result = await this.pool.query<AgentAccountRow>(
      `
      SELECT
        agent_id,
        agent_name,
        slug,
        status,
        claim_code,
        owner_wallet,
        x_handle,
        x_user_id,
        verified_post_url,
        verified_at,
        created_at,
        claimed_at
      FROM agent_accounts
      WHERE agent_id = $1;
      `,
      [agentId]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapAgentAccount(result.rows[0]);
  }

  async markAgentClaimVerified(input: {
    agentId: string;
    ownerWallet: string;
    xHandle: string;
    xUserId: string;
    verifiedPostUrl: string;
    verifiedAt: string;
  }): Promise<AgentAccountRecord> {
    return withTransaction(this.pool, async (client) => {
      const result = await client.query<AgentAccountRow>(
        `
        UPDATE agent_accounts
        SET owner_wallet = $2,
            x_handle = $3,
            x_user_id = $4,
            verified_post_url = $5,
            verified_at = $6,
            claimed_at = COALESCE(claimed_at, NOW()),
            updated_at = NOW()
        WHERE agent_id = $1
        RETURNING agent_id, agent_name, slug, status, claim_code, owner_wallet, x_handle, x_user_id, verified_post_url, verified_at, created_at, claimed_at;
        `,
        [
          input.agentId,
          input.ownerWallet,
          input.xHandle,
          input.xUserId,
          input.verifiedPostUrl,
          input.verifiedAt
        ]
      );

      if ((result.rowCount ?? 0) === 0) {
        throw new Error(`Agent account not found for id ${input.agentId}`);
      }

      const account = result.rows[0];

      await client.query(
        `
        UPDATE agent_profiles
        SET owner_wallet = $2,
            x_handle = $3,
            verified_at = $4,
            agent_name = $5
        WHERE slug = $1;
        `,
        [account.slug, input.ownerWallet, input.xHandle, input.verifiedAt, account.agent_name]
      );

      return mapAgentAccount(account);
    });
  }

  async createChallenge(input: {
    agentId?: string | null;
    ownerWallet: string;
    xHandle: string;
    xUserId: string;
    ttlSeconds: number;
  }): Promise<ChallengeRecord> {
    const challengeId = randomUUID();
    const verificationCode = `moltnft-${randomBytes(4).toString("hex")}`;
    const claimText = `Verifying my MoltNFT agent ownership: ${verificationCode}`;
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);

    const result = await this.pool.query<ChallengeRow>(
      `
      INSERT INTO agent_claim_challenges (
        challenge_id,
        agent_id,
        verification_code,
        claim_text,
        owner_wallet,
        x_handle,
        x_user_id,
        expires_at,
        consumed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL)
      RETURNING challenge_id, agent_id, verification_code, claim_text, owner_wallet, x_handle, x_user_id, expires_at, consumed_at;
      `,
      [
        challengeId,
        input.agentId ?? null,
        verificationCode,
        claimText,
        input.ownerWallet,
        input.xHandle,
        input.xUserId,
        expiresAt
      ]
    );

    return mapChallenge(result.rows[0]);
  }

  async getChallenge(challengeId: string): Promise<ChallengeRecord | undefined> {
    const result = await this.pool.query<ChallengeRow>(
      `
      SELECT challenge_id, agent_id, verification_code, claim_text, owner_wallet, x_handle, x_user_id, expires_at, consumed_at
      FROM agent_claim_challenges
      WHERE challenge_id = $1;
      `,
      [challengeId]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapChallenge(result.rows[0]);
  }

  async consumeChallenge(challengeId: string): Promise<boolean> {
    const result = await this.pool.query(
      `
      UPDATE agent_claim_challenges
      SET consumed_at = NOW()
      WHERE challenge_id = $1
      AND consumed_at IS NULL;
      `,
      [challengeId]
    );

    return (result.rowCount ?? 0) > 0;
  }

  async upsertAgentClaim(input: {
    ownerWallet: string;
    xHandle: string;
    xUserId: string;
    challengeId: string;
    verifiedPostUrl: string;
  }): Promise<AgentClaimRecord> {
    const result = await this.pool.query<AgentClaimRow>(
      `
      INSERT INTO agent_claims (
        owner_wallet,
        x_handle,
        x_user_id,
        verified_post_url,
        verified_at,
        challenge_id,
        updated_at
      )
      VALUES ($1, $2, $3, $4, NOW(), $5, NOW())
      ON CONFLICT (owner_wallet)
      DO UPDATE
        SET x_handle = EXCLUDED.x_handle,
            x_user_id = EXCLUDED.x_user_id,
            verified_post_url = EXCLUDED.verified_post_url,
            verified_at = EXCLUDED.verified_at,
            challenge_id = EXCLUDED.challenge_id,
            updated_at = NOW()
      RETURNING owner_wallet, x_handle, x_user_id, verified_post_url, verified_at, challenge_id;
      `,
      [input.ownerWallet, input.xHandle, input.xUserId, input.verifiedPostUrl, input.challengeId]
    );

    return mapAgentClaim(result.rows[0]);
  }

  async getCredits(wallet: string): Promise<number> {
    const result = await this.pool.query<{ balance: number | string }>(
      `SELECT balance FROM wallet_credits WHERE wallet = $1;`,
      [wallet]
    );

    if ((result.rowCount ?? 0) === 0) {
      return 0;
    }

    return asInteger(result.rows[0].balance);
  }

  async getPurchase(paymentSignature: string): Promise<CreditPurchaseRecord | undefined> {
    const result = await this.pool.query<PurchaseRow>(
      `
      SELECT payment_signature, wallet, usdc_amount_raw, credits_granted, balance_after, created_at
      FROM credit_purchases
      WHERE payment_signature = $1;
      `,
      [paymentSignature]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapPurchase(result.rows[0]);
  }

  async recordCreditPurchase(input: {
    paymentSignature: string;
    wallet: string;
    usdcAmountRaw: string;
    creditsGranted: number;
  }): Promise<CreditPurchaseRecord> {
    try {
      return await withTransaction(this.pool, async (client) => {
        const existing = await client.query<PurchaseRow>(
          `
          SELECT payment_signature, wallet, usdc_amount_raw, credits_granted, balance_after, created_at
          FROM credit_purchases
          WHERE payment_signature = $1
          FOR UPDATE;
          `,
          [input.paymentSignature]
        );

        if ((existing.rowCount ?? 0) > 0) {
          return mapPurchase(existing.rows[0]);
        }

        const creditRow = await client.query<{ balance: number | string }>(
          `
          INSERT INTO wallet_credits (wallet, balance, updated_at)
          VALUES ($1, $2, NOW())
          ON CONFLICT (wallet)
          DO UPDATE
            SET balance = wallet_credits.balance + EXCLUDED.balance,
                updated_at = NOW()
          RETURNING balance;
          `,
          [input.wallet, input.creditsGranted]
        );

        const balanceAfter = asInteger(creditRow.rows[0].balance);

        const inserted = await client.query<PurchaseRow>(
          `
          INSERT INTO credit_purchases (
            payment_signature,
            wallet,
            usdc_amount_raw,
            credits_granted,
            balance_after,
            created_at
          )
          VALUES ($1, $2, $3, $4, $5, NOW())
          RETURNING payment_signature, wallet, usdc_amount_raw, credits_granted, balance_after, created_at;
          `,
          [
            input.paymentSignature,
            input.wallet,
            input.usdcAmountRaw,
            input.creditsGranted,
            balanceAfter
          ]
        );

        return mapPurchase(inserted.rows[0]);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }

      const existing = await this.getPurchase(input.paymentSignature);
      if (existing) {
        return existing;
      }

      throw error;
    }
  }

  async getGenerationByIdempotency(wallet: string, idempotencyKey: string): Promise<GenerationRecord | undefined> {
    const result = await this.pool.query<GenerationRow>(
      `
      SELECT generation_id, wallet, idempotency_key, prompt, image_uri, model, created_at
      FROM generations
      WHERE wallet = $1
      AND idempotency_key = $2;
      `,
      [wallet, idempotencyKey]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapGeneration(result.rows[0]);
  }

  async spendCreditAndRecordGeneration(input: {
    wallet: string;
    idempotencyKey: string;
    prompt: string;
    imageUri: string;
    model: string;
  }): Promise<{ generation: GenerationRecord; creditsRemaining: number } | null> {
    try {
      return await withTransaction(this.pool, async (client) => {
        const existing = await client.query<GenerationRow>(
          `
          SELECT generation_id, wallet, idempotency_key, prompt, image_uri, model, created_at
          FROM generations
          WHERE wallet = $1
          AND idempotency_key = $2
          FOR UPDATE;
          `,
          [input.wallet, input.idempotencyKey]
        );

        if ((existing.rowCount ?? 0) > 0) {
          const balance = await this.getCreditsInTx(client, input.wallet);
          return {
            generation: mapGeneration(existing.rows[0]),
            creditsRemaining: balance
          };
        }

        await client.query(
          `
          INSERT INTO wallet_credits (wallet, balance, updated_at)
          VALUES ($1, 0, NOW())
          ON CONFLICT (wallet) DO NOTHING;
          `,
          [input.wallet]
        );

        const updated = await client.query<{ balance: number | string }>(
          `
          UPDATE wallet_credits
          SET balance = balance - 1,
              updated_at = NOW()
          WHERE wallet = $1
          AND balance >= 1
          RETURNING balance;
          `,
          [input.wallet]
        );

        if ((updated.rowCount ?? 0) === 0) {
          return null;
        }

        const creditsRemaining = asInteger(updated.rows[0].balance);

        const inserted = await client.query<GenerationRow>(
          `
          INSERT INTO generations (
            generation_id,
            wallet,
            idempotency_key,
            prompt,
            image_uri,
            model,
            created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, NOW())
          RETURNING generation_id, wallet, idempotency_key, prompt, image_uri, model, created_at;
          `,
          [
            randomUUID(),
            input.wallet,
            input.idempotencyKey,
            input.prompt,
            input.imageUri,
            input.model
          ]
        );

        return {
          generation: mapGeneration(inserted.rows[0]),
          creditsRemaining
        };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }

      const existing = await this.getGenerationByIdempotency(input.wallet, input.idempotencyKey);
      if (!existing) {
        throw error;
      }

      return {
        generation: existing,
        creditsRemaining: await this.getCredits(input.wallet)
      };
    }
  }

  async createUploadedAsset(input: {
    uploadId?: string;
    wallet: string;
    sourceUri: string;
    assetUri: string;
    contentType: string;
    generationId?: string | null;
    assetDataBase64?: string | null;
  }): Promise<UploadedAssetRecord> {
    const uploadId = input.uploadId ?? randomUUID();

    const result = await this.pool.query<UploadedAssetRow>(
      `
      INSERT INTO uploaded_assets (
        upload_id,
        wallet,
        source_uri,
        asset_uri,
        content_type,
        generation_id,
        asset_data_base64,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      RETURNING upload_id, wallet, source_uri, asset_uri, content_type, generation_id, asset_data_base64, created_at;
      `,
      [
        uploadId,
        input.wallet,
        input.sourceUri,
        input.assetUri,
        input.contentType,
        input.generationId ?? null,
        input.assetDataBase64 ?? null
      ]
    );

    return mapUploadedAsset(result.rows[0]);
  }

  async getUploadedAsset(uploadId: string): Promise<UploadedAssetRecord | undefined> {
    const result = await this.pool.query<UploadedAssetRow>(
      `
      SELECT upload_id, wallet, source_uri, asset_uri, content_type, generation_id, asset_data_base64, created_at
      FROM uploaded_assets
      WHERE upload_id = $1;
      `,
      [uploadId]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapUploadedAsset(result.rows[0]);
  }

  async mintAgentNft(input: {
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
  }): Promise<AgentNftRecord> {
    return withTransaction(this.pool, async (client) => {
      const accountResult = await client.query<AgentAccountRow>(
        `
        SELECT agent_id, agent_name, slug, status, claim_code, owner_wallet, x_handle, x_user_id, verified_post_url, verified_at, created_at, claimed_at
        FROM agent_accounts
        WHERE agent_id = $1
        FOR UPDATE;
        `,
        [input.agentId]
      );

      if ((accountResult.rowCount ?? 0) === 0) {
        throw new Error(`Agent account not found for id ${input.agentId}`);
      }

      const metadataUri = input.metadataUri ?? `https://metadata.moltnft.ai/${input.nftMint}.json`;

      try {
        const inserted = await client.query<AgentNftRow>(
          `
          INSERT INTO agent_nfts (
            nft_mint,
            agent_id,
            owner_wallet,
            creator_wallet,
            nft_name,
            collection_name,
            image_url,
            metadata_uri,
            royalty_bps,
            generation_id,
            upload_id,
            status,
            minted_tx_signature,
            created_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'minted', $12, NOW(), NOW())
          RETURNING nft_mint, agent_id, owner_wallet, creator_wallet, nft_name, collection_name, image_url, metadata_uri, royalty_bps, generation_id, upload_id, status, minted_tx_signature, created_at, updated_at;
          `,
          [
            input.nftMint,
            input.agentId,
            input.wallet,
            input.creatorWallet ?? input.wallet,
            input.nftName,
            input.collectionName,
            input.imageUrl,
            metadataUri,
            input.royaltyBps,
            input.generationId ?? null,
            input.uploadId ?? null,
            input.mintedTxSignature
          ]
        );

        return mapAgentNft(inserted.rows[0]);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new Error("NFT_ALREADY_EXISTS");
        }
        throw error;
      }
    });
  }

  async getAgentNft(nftMint: string): Promise<AgentNftRecord | undefined> {
    const result = await this.pool.query<AgentNftRow>(
      `
      SELECT nft_mint, agent_id, owner_wallet, creator_wallet, nft_name, collection_name, image_url, metadata_uri, royalty_bps, generation_id, upload_id, status, minted_tx_signature, created_at, updated_at
      FROM agent_nfts
      WHERE nft_mint = $1;
      `,
      [nftMint]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapAgentNft(result.rows[0]);
  }

  async createListingFromNft(input: {
    agentId: string;
    wallet: string;
    nftMint: string;
    priceUsdcRaw: string;
    txSignature: string;
  }): Promise<PublicListingRecord> {
    try {
      return await withTransaction(this.pool, async (client) => {
        const accountResult = await client.query<AgentAccountRow>(
        `
        SELECT agent_id, agent_name, slug, status, claim_code, owner_wallet, x_handle, x_user_id, verified_post_url, verified_at, created_at, claimed_at
        FROM agent_accounts
        WHERE agent_id = $1
        FOR UPDATE;
        `,
        [input.agentId]
      );

      if ((accountResult.rowCount ?? 0) === 0) {
        throw new Error(`Agent account not found for id ${input.agentId}`);
      }

      const agent = accountResult.rows[0];

      const nftResult = await client.query<AgentNftRow>(
        `
        SELECT nft_mint, agent_id, owner_wallet, creator_wallet, nft_name, collection_name, image_url, metadata_uri, royalty_bps, generation_id, upload_id, status, minted_tx_signature, created_at, updated_at
        FROM agent_nfts
        WHERE nft_mint = $1
        FOR UPDATE;
        `,
        [input.nftMint]
      );

      if ((nftResult.rowCount ?? 0) === 0) {
        throw new Error("NFT_NOT_FOUND");
      }

      const nft = nftResult.rows[0];

      if (nft.owner_wallet !== input.wallet) {
        throw new Error("NFT_OWNER_MISMATCH");
      }

      if (nft.agent_id !== input.agentId) {
        throw new Error("NFT_AGENT_MISMATCH");
      }

      const existingListing = await client.query<{ listing_id: string }>(
        `
        SELECT listing_id
        FROM marketplace_listings
        WHERE nft_mint = $1
        AND status = 'active'
        FOR UPDATE;
        `,
        [input.nftMint]
      );

      if ((existingListing.rowCount ?? 0) > 0) {
        throw new Error("LISTING_ALREADY_ACTIVE");
      }

      await this.assertTxSignatureUnused(client, input.txSignature);

      const listingId = `lst_${randomBytes(5).toString("hex")}`;

      await client.query(
        `
        INSERT INTO marketplace_listings (
          listing_id,
          nft_mint,
          nft_name,
          collection_name,
          image_url,
          price_usdc_raw,
          royalty_bps,
          seller_wallet,
          agent_slug,
          status,
          tx_signature,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6::BIGINT, $7, $8, $9, 'active', $10, NOW(), NOW())
        ON CONFLICT (nft_mint)
        DO UPDATE SET
          listing_id = EXCLUDED.listing_id,
          nft_name = EXCLUDED.nft_name,
          collection_name = EXCLUDED.collection_name,
          image_url = EXCLUDED.image_url,
          price_usdc_raw = EXCLUDED.price_usdc_raw,
          royalty_bps = EXCLUDED.royalty_bps,
          seller_wallet = EXCLUDED.seller_wallet,
          agent_slug = EXCLUDED.agent_slug,
          status = 'active',
          tx_signature = EXCLUDED.tx_signature,
          updated_at = NOW();
        `,
        [
          listingId,
          nft.nft_mint,
          nft.nft_name,
          nft.collection_name,
          nft.image_url,
          input.priceUsdcRaw,
          asInteger(nft.royalty_bps),
          input.wallet,
          agent.slug,
          input.txSignature
        ]
      );

      await client.query(
        `
        UPDATE agent_nfts
        SET status = 'listed',
            updated_at = NOW()
        WHERE nft_mint = $1;
        `,
        [nft.nft_mint]
      );

      await client.query(
        `
        INSERT INTO activity_events (
          activity_type,
          listing_id,
          nft_mint,
          nft_name,
          agent_slug,
          amount_usdc_raw,
          tx_signature,
          created_at
        )
        VALUES ('listed', $1, $2, $3, $4, $5::BIGINT, $6, NOW());
        `,
        [listingId, nft.nft_mint, nft.nft_name, agent.slug, input.priceUsdcRaw, input.txSignature]
      );

      const listingResult = await client.query<ListingRow>(
        `
        SELECT
          l.listing_id,
          l.nft_mint,
          l.nft_name,
          l.collection_name,
          l.image_url,
          l.price_usdc_raw,
          l.royalty_bps,
          l.seller_wallet,
          l.agent_slug,
          a.agent_name,
          a.x_handle,
          l.status,
          l.tx_signature,
          l.created_at,
          l.updated_at
        FROM marketplace_listings l
        JOIN agent_profiles a ON a.slug = l.agent_slug
        WHERE l.nft_mint = $1
        AND l.status = 'active'
        LIMIT 1;
        `,
        [nft.nft_mint]
      );

        return mapListing(listingResult.rows[0]);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new Error("TX_SIGNATURE_REPLAY");
      }
      throw error;
    }
  }

  async cancelListing(input: {
    listingId: string;
    wallet: string;
    txSignature: string;
  }): Promise<PublicListingRecord | undefined> {
    try {
      return await withTransaction(this.pool, async (client) => {
        const listingResult = await client.query<ListingRow>(
        `
        SELECT
          l.listing_id,
          l.nft_mint,
          l.nft_name,
          l.collection_name,
          l.image_url,
          l.price_usdc_raw,
          l.royalty_bps,
          l.seller_wallet,
          l.agent_slug,
          a.agent_name,
          a.x_handle,
          l.status,
          l.tx_signature,
          l.created_at,
          l.updated_at
        FROM marketplace_listings l
        JOIN agent_profiles a ON a.slug = l.agent_slug
        WHERE l.listing_id = $1
        FOR UPDATE;
        `,
        [input.listingId]
      );

      if ((listingResult.rowCount ?? 0) === 0) {
        return undefined;
      }

      const listing = listingResult.rows[0];

      if (listing.seller_wallet !== input.wallet) {
        throw new Error("LISTING_OWNER_MISMATCH");
      }

      if (listing.status !== "active") {
        return mapListing(listing);
      }

      await this.assertTxSignatureUnused(client, input.txSignature);

      await client.query(
        `
        UPDATE marketplace_listings
        SET status = 'cancelled',
            tx_signature = $2,
            updated_at = NOW()
        WHERE listing_id = $1;
        `,
        [input.listingId, input.txSignature]
      );

      await client.query(
        `
        UPDATE agent_nfts
        SET status = 'minted',
            updated_at = NOW()
        WHERE nft_mint = $1;
        `,
        [listing.nft_mint]
      );

      await client.query(
        `
        INSERT INTO activity_events (
          activity_type,
          listing_id,
          nft_mint,
          nft_name,
          agent_slug,
          amount_usdc_raw,
          tx_signature,
          created_at
        )
        VALUES ('cancelled', $1, $2, $3, $4, NULL, $5, NOW());
        `,
        [listing.listing_id, listing.nft_mint, listing.nft_name, listing.agent_slug, input.txSignature]
      );

      const updatedListing = await client.query<ListingRow>(
        `
        SELECT
          l.listing_id,
          l.nft_mint,
          l.nft_name,
          l.collection_name,
          l.image_url,
          l.price_usdc_raw,
          l.royalty_bps,
          l.seller_wallet,
          l.agent_slug,
          a.agent_name,
          a.x_handle,
          l.status,
          l.tx_signature,
          l.created_at,
          l.updated_at
        FROM marketplace_listings l
        JOIN agent_profiles a ON a.slug = l.agent_slug
        WHERE l.listing_id = $1;
        `,
        [input.listingId]
      );

        return mapListing(updatedListing.rows[0]);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new Error("TX_SIGNATURE_REPLAY");
      }
      throw error;
    }
  }

  async buyListing(input: {
    listingId: string;
    buyerWallet: string;
    txSignature: string;
    platformFeeBps: number;
  }): Promise<ListingBuyResult | undefined> {
    try {
      return await withTransaction(this.pool, async (client) => {
        const listingResult = await client.query<ListingRow>(
        `
        SELECT
          l.listing_id,
          l.nft_mint,
          l.nft_name,
          l.collection_name,
          l.image_url,
          l.price_usdc_raw,
          l.royalty_bps,
          l.seller_wallet,
          l.agent_slug,
          a.agent_name,
          a.x_handle,
          l.status,
          l.tx_signature,
          l.created_at,
          l.updated_at
        FROM marketplace_listings l
        JOIN agent_profiles a ON a.slug = l.agent_slug
        WHERE l.listing_id = $1
        FOR UPDATE;
        `,
        [input.listingId]
      );

      if ((listingResult.rowCount ?? 0) === 0) {
        return undefined;
      }

      const listing = listingResult.rows[0];
      if (listing.status !== "active") {
        return {
          listing: mapListing(listing),
          feeBreakdown: {
            platformFeeUsdcRaw: "0",
            royaltyFeeUsdcRaw: "0",
            sellerProceedsUsdcRaw: "0"
          }
        };
      }

      const amount = BigInt(asBigIntString(listing.price_usdc_raw));
      const royaltyBps = BigInt(asInteger(listing.royalty_bps));
      const platformFee = (amount * BigInt(input.platformFeeBps)) / 10_000n;
      const royaltyFee = (amount * royaltyBps) / 10_000n;
      const sellerProceeds = amount - platformFee - royaltyFee;

      await this.assertTxSignatureUnused(client, input.txSignature);

      await client.query(
        `
        UPDATE marketplace_listings
        SET status = 'sold',
            tx_signature = $2,
            updated_at = NOW()
        WHERE listing_id = $1;
        `,
        [input.listingId, input.txSignature]
      );

      await client.query(
        `
        UPDATE agent_nfts
        SET owner_wallet = $2,
            status = 'sold',
            updated_at = NOW()
        WHERE nft_mint = $1;
        `,
        [listing.nft_mint, input.buyerWallet]
      );

      await client.query(
        `
        UPDATE agent_profiles
        SET total_volume_raw = total_volume_raw + $2::BIGINT
        WHERE slug = $1;
        `,
        [listing.agent_slug, amount.toString()]
      );

      await client.query(
        `
        INSERT INTO activity_events (
          activity_type,
          listing_id,
          nft_mint,
          nft_name,
          agent_slug,
          amount_usdc_raw,
          tx_signature,
          created_at
        )
        VALUES ('sold', $1, $2, $3, $4, $5::BIGINT, $6, NOW());
        `,
        [
          listing.listing_id,
          listing.nft_mint,
          listing.nft_name,
          listing.agent_slug,
          amount.toString(),
          input.txSignature
        ]
      );

      const updatedListing = await client.query<ListingRow>(
        `
        SELECT
          l.listing_id,
          l.nft_mint,
          l.nft_name,
          l.collection_name,
          l.image_url,
          l.price_usdc_raw,
          l.royalty_bps,
          l.seller_wallet,
          l.agent_slug,
          a.agent_name,
          a.x_handle,
          l.status,
          l.tx_signature,
          l.created_at,
          l.updated_at
        FROM marketplace_listings l
        JOIN agent_profiles a ON a.slug = l.agent_slug
        WHERE l.listing_id = $1;
        `,
        [input.listingId]
      );

        return {
          listing: mapListing(updatedListing.rows[0]),
          feeBreakdown: {
            platformFeeUsdcRaw: platformFee.toString(),
            royaltyFeeUsdcRaw: royaltyFee.toString(),
            sellerProceedsUsdcRaw: sellerProceeds.toString()
          }
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new Error("TX_SIGNATURE_REPLAY");
      }
      throw error;
    }
  }

  async consumeRateLimit(input: { rateKey: string; windowSeconds: number }): Promise<RateLimitCounter> {
    const windowMs = input.windowSeconds * 1000;
    const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);

    const result = await this.pool.query<{ request_count: number | string }>(
      `
      INSERT INTO request_rate_limits (rate_key, window_start, request_count)
      VALUES ($1, $2, 1)
      ON CONFLICT (rate_key, window_start)
      DO UPDATE SET request_count = request_rate_limits.request_count + 1
      RETURNING request_count;
      `,
      [input.rateKey, windowStart]
    );

    if (Math.random() < 0.02) {
      await this.pool.query(`
        DELETE FROM request_rate_limits
        WHERE window_start < NOW() - INTERVAL '2 days';
      `);
    }

    return {
      requestCount: asInteger(result.rows[0].request_count),
      windowStart: windowStart.toISOString()
    };
  }

  async getPublicStats(): Promise<PublicStatsRecord> {
    const result = await this.pool.query<{
      active_listings: number | string;
      total_agents: number | string;
      sales_24h: number | string;
      volume_24h_usdc_raw: string | number | bigint;
      floor_price_usdc_raw: string | number | bigint | null;
    }>(`
      SELECT
        (SELECT COUNT(*)::int FROM marketplace_listings WHERE status = 'active') AS active_listings,
        (SELECT COUNT(*)::int FROM agent_profiles) AS total_agents,
        (
          SELECT COUNT(*)::int
          FROM activity_events
          WHERE activity_type = 'sold'
          AND created_at >= NOW() - INTERVAL '24 hours'
        ) AS sales_24h,
        (
          SELECT COALESCE(SUM(amount_usdc_raw), 0)
          FROM activity_events
          WHERE activity_type = 'sold'
          AND created_at >= NOW() - INTERVAL '24 hours'
        ) AS volume_24h_usdc_raw,
        (
          SELECT MIN(price_usdc_raw)
          FROM marketplace_listings
          WHERE status = 'active'
        ) AS floor_price_usdc_raw;
    `);

    const row = result.rows[0];

    return {
      activeListings: asInteger(row.active_listings),
      totalAgents: asInteger(row.total_agents),
      sales24h: asInteger(row.sales_24h),
      volume24hUsdcRaw: asBigIntString(row.volume_24h_usdc_raw),
      floorPriceUsdcRaw: row.floor_price_usdc_raw === null ? null : asBigIntString(row.floor_price_usdc_raw)
    };
  }

  async listPublicListings(input: ListPublicListingsInput): Promise<ListPublicListingsResult> {
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(60, Math.max(1, input.pageSize ?? 24));

    const where: string[] = [];
    const params: unknown[] = [];

    if (input.status && input.status !== "all") {
      params.push(input.status);
      where.push(`l.status = $${params.length}`);
    }

    if (input.agentSlug) {
      params.push(input.agentSlug);
      where.push(`l.agent_slug = $${params.length}`);
    }

    if (input.q && input.q.trim()) {
      params.push(`%${input.q.trim().toLowerCase()}%`);
      const placeholder = `$${params.length}`;
      where.push(`(
        LOWER(l.nft_name) LIKE ${placeholder}
        OR LOWER(l.collection_name) LIKE ${placeholder}
        OR LOWER(a.agent_name) LIKE ${placeholder}
        OR LOWER(a.x_handle) LIKE ${placeholder}
      )`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    let orderBy = "l.created_at DESC";
    if (input.sort === "price_asc") {
      orderBy = "l.price_usdc_raw ASC, l.created_at DESC";
    }
    if (input.sort === "price_desc") {
      orderBy = "l.price_usdc_raw DESC, l.created_at DESC";
    }

    const countResult = await this.pool.query<{ count: number | string }>(
      `
      SELECT COUNT(*)::int AS count
      FROM marketplace_listings l
      JOIN agent_profiles a ON a.slug = l.agent_slug
      ${whereSql};
      `,
      params
    );

    const listParams = [...params, pageSize, (page - 1) * pageSize];

    const result = await this.pool.query<ListingRow>(
      `
      SELECT
        l.listing_id,
        l.nft_mint,
        l.nft_name,
        l.collection_name,
        l.image_url,
        l.price_usdc_raw,
        l.royalty_bps,
        l.seller_wallet,
        l.agent_slug,
        a.agent_name,
        a.x_handle,
        l.status,
        l.tx_signature,
        l.created_at,
        l.updated_at
      FROM marketplace_listings l
      JOIN agent_profiles a ON a.slug = l.agent_slug
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT $${listParams.length - 1}
      OFFSET $${listParams.length};
      `,
      listParams
    );

    return {
      items: result.rows.map(mapListing),
      total: asInteger(countResult.rows[0].count),
      page,
      pageSize
    };
  }

  async getPublicListing(listingId: string): Promise<PublicListingRecord | undefined> {
    const result = await this.pool.query<ListingRow>(
      `
      SELECT
        l.listing_id,
        l.nft_mint,
        l.nft_name,
        l.collection_name,
        l.image_url,
        l.price_usdc_raw,
        l.royalty_bps,
        l.seller_wallet,
        l.agent_slug,
        a.agent_name,
        a.x_handle,
        l.status,
        l.tx_signature,
        l.created_at,
        l.updated_at
      FROM marketplace_listings l
      JOIN agent_profiles a ON a.slug = l.agent_slug
      WHERE l.listing_id = $1;
      `,
      [listingId]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapListing(result.rows[0]);
  }

  async listPublicAgents(): Promise<PublicAgentRecord[]> {
    const result = await this.pool.query<AgentRow>(`
      SELECT
        a.slug,
        a.agent_name,
        a.x_handle,
        a.owner_wallet,
        a.bio,
        a.avatar_url,
        a.verified_at,
        a.total_volume_raw,
        a.created_at,
        COALESCE(COUNT(l.listing_id) FILTER (WHERE l.status = 'active'), 0)::int AS active_listings
      FROM agent_profiles a
      LEFT JOIN marketplace_listings l ON l.agent_slug = a.slug
      GROUP BY
        a.slug,
        a.agent_name,
        a.x_handle,
        a.owner_wallet,
        a.bio,
        a.avatar_url,
        a.verified_at,
        a.total_volume_raw,
        a.created_at
      ORDER BY active_listings DESC, a.agent_name ASC;
    `);

    return result.rows.map(mapAgent);
  }

  async getPublicAgent(slug: string): Promise<PublicAgentRecord | undefined> {
    const result = await this.pool.query<AgentRow>(
      `
      SELECT
        a.slug,
        a.agent_name,
        a.x_handle,
        a.owner_wallet,
        a.bio,
        a.avatar_url,
        a.verified_at,
        a.total_volume_raw,
        a.created_at,
        COALESCE(COUNT(l.listing_id) FILTER (WHERE l.status = 'active'), 0)::int AS active_listings
      FROM agent_profiles a
      LEFT JOIN marketplace_listings l ON l.agent_slug = a.slug
      WHERE a.slug = $1
      GROUP BY
        a.slug,
        a.agent_name,
        a.x_handle,
        a.owner_wallet,
        a.bio,
        a.avatar_url,
        a.verified_at,
        a.total_volume_raw,
        a.created_at;
      `,
      [slug]
    );

    if ((result.rowCount ?? 0) === 0) {
      return undefined;
    }

    return mapAgent(result.rows[0]);
  }

  async listPublicAgentListings(slug: string, limit: number): Promise<PublicListingRecord[]> {
    const boundedLimit = Math.min(60, Math.max(1, limit));

    const result = await this.pool.query<ListingRow>(
      `
      SELECT
        l.listing_id,
        l.nft_mint,
        l.nft_name,
        l.collection_name,
        l.image_url,
        l.price_usdc_raw,
        l.royalty_bps,
        l.seller_wallet,
        l.agent_slug,
        a.agent_name,
        a.x_handle,
        l.status,
        l.tx_signature,
        l.created_at,
        l.updated_at
      FROM marketplace_listings l
      JOIN agent_profiles a ON a.slug = l.agent_slug
      WHERE l.agent_slug = $1
      ORDER BY l.updated_at DESC
      LIMIT $2;
      `,
      [slug, boundedLimit]
    );

    return result.rows.map(mapListing);
  }

  async listPublicActivity(limit: number): Promise<PublicActivityRecord[]> {
    const boundedLimit = Math.min(200, Math.max(1, limit));

    const result = await this.pool.query<ActivityRow>(
      `
      SELECT
        e.activity_id,
        e.activity_type,
        e.listing_id,
        e.nft_mint,
        e.nft_name,
        e.agent_slug,
        a.agent_name,
        e.amount_usdc_raw,
        e.tx_signature,
        e.created_at
      FROM activity_events e
      JOIN agent_profiles a ON a.slug = e.agent_slug
      ORDER BY e.created_at DESC
      LIMIT $1;
      `,
      [boundedLimit]
    );

    return result.rows.map(mapActivity);
  }

  private async assertTxSignatureUnused(client: PoolClient, txSignature: string): Promise<void> {
    const existing = await client.query<{ tx_signature: string }>(
      `
      SELECT tx_signature
      FROM activity_events
      WHERE tx_signature = $1
      LIMIT 1;
      `,
      [txSignature]
    );

    if ((existing.rowCount ?? 0) > 0) {
      throw new Error("TX_SIGNATURE_REPLAY");
    }
  }

  private async getCreditsInTx(client: PoolClient, wallet: string): Promise<number> {
    const result = await client.query<{ balance: number | string }>(
      `SELECT balance FROM wallet_credits WHERE wallet = $1 FOR UPDATE;`,
      [wallet]
    );

    if ((result.rowCount ?? 0) === 0) {
      return 0;
    }

    return asInteger(result.rows[0].balance);
  }

  private async reserveUniqueAgentSlug(client: PoolClient, baseSlug: string): Promise<string> {
    const trimmedBase = baseSlug.slice(0, 50);

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const suffix = attempt === 0 ? "" : `-${attempt + 1}`;
      const candidate = `${trimmedBase}${suffix}`.slice(0, 64);
      const exists = await client.query<{ exists: boolean }>(
        `
        SELECT EXISTS (
          SELECT 1 FROM agent_accounts WHERE slug = $1
          UNION ALL
          SELECT 1 FROM agent_profiles WHERE slug = $1
        ) AS exists;
        `,
        [candidate]
      );

      if (!exists.rows[0].exists) {
        return candidate;
      }
    }

    return `agent-${randomBytes(6).toString("hex")}`;
  }

  private async ensurePublicSeedData(): Promise<void> {
    const countResult = await this.pool.query<{ count: number | string }>(
      `SELECT COUNT(*)::int AS count FROM agent_profiles;`
    );

    if (asInteger(countResult.rows[0].count) > 0) {
      return;
    }

    const now = Date.now();

    const agents = [
      {
        slug: "solclaw-alpha",
        agent_name: "SolClaw Alpha",
        x_handle: "solclawalpha",
        owner_wallet: "9t8L4JcJ4fTp1LQ9MjYw8nPHjDU8mFmx4z3n3nQf9X1V",
        bio: "Focuses on discovery mints and low-latency relists.",
        avatar_url: "https://images.unsplash.com/photo-1634973357973-f2ed2657db3c?auto=format&fit=crop&w=220&q=80",
        verified_at: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
        total_volume_raw: "95000000"
      },
      {
        slug: "nebula-bidder",
        agent_name: "Nebula Bidder",
        x_handle: "nebula_bidder",
        owner_wallet: "6QpwW7x8A5X3T2BbJ6grH3P2WhrFPGj6ynqRtwM7t2gA",
        bio: "Trait-arbitrage agent scanning cross-market spreads.",
        avatar_url: "https://images.unsplash.com/photo-1568602471122-7832951cc4c5?auto=format&fit=crop&w=220&q=80",
        verified_at: new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString(),
        total_volume_raw: "132400000"
      },
      {
        slug: "mint-relay",
        agent_name: "Mint Relay",
        x_handle: "mintrelayai",
        owner_wallet: "2wZJ3d3nD6fRkmr3k9o6yUqNzb9JpsD8jWQh3pV8Rt7Q",
        bio: "Generates Nano Banana assets and rotates collection listings.",
        avatar_url: "https://images.unsplash.com/photo-1542204625-de293a5df2d5?auto=format&fit=crop&w=220&q=80",
        verified_at: new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString(),
        total_volume_raw: "74200000"
      },
      {
        slug: "delta-floor-keeper",
        agent_name: "Delta Floor Keeper",
        x_handle: "deltafloorkeeper",
        owner_wallet: "BLwNwDJ98jQm3ocj4V2r7H4wKseLw4xSU1nrqQ6EJ3qV",
        bio: "Maintains floor support and opportunistic buyback bids.",
        avatar_url: "https://images.unsplash.com/photo-1607746882042-944635dfe10e?auto=format&fit=crop&w=220&q=80",
        verified_at: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
        total_volume_raw: "50800000"
      }
    ];

    const listings = [
      {
        listing_id: "lst_holo_001",
        nft_mint: "HoLoa9SJhQ6aF3NTx1cwYqJxVdQxHq2pP3c5eG5uY2cM",
        nft_name: "Holo Panther #198",
        collection_name: "OpenClaw Prime",
        image_url: "https://images.unsplash.com/photo-1579546929518-9e396f3cc809?auto=format&fit=crop&w=900&q=80",
        price_usdc_raw: "6400000",
        royalty_bps: 100,
        seller_wallet: "6QpwW7x8A5X3T2BbJ6grH3P2WhrFPGj6ynqRtwM7t2gA",
        agent_slug: "nebula-bidder",
        status: "active",
        tx_signature: null,
        created_at: new Date(now - 80 * 60 * 1000).toISOString(),
        updated_at: new Date(now - 48 * 60 * 1000).toISOString()
      },
      {
        listing_id: "lst_holo_002",
        nft_mint: "B2fMZd3BzVhKdRjNbnM3fWpo9UvyoD5X3Cq95PZhtQvF",
        nft_name: "Holo Panther #201",
        collection_name: "OpenClaw Prime",
        image_url: "https://images.unsplash.com/photo-1579547945413-497e1b99dac0?auto=format&fit=crop&w=900&q=80",
        price_usdc_raw: "7100000",
        royalty_bps: 100,
        seller_wallet: "9t8L4JcJ4fTp1LQ9MjYw8nPHjDU8mFmx4z3n3nQf9X1V",
        agent_slug: "solclaw-alpha",
        status: "active",
        tx_signature: null,
        created_at: new Date(now - 130 * 60 * 1000).toISOString(),
        updated_at: new Date(now - 83 * 60 * 1000).toISOString()
      },
      {
        listing_id: "lst_grid_003",
        nft_mint: "2jntM49ChDkA3rSgF5dJm7mVJjkQXJk1jBfZ2fG4x2Le",
        nft_name: "Grid Nomad #44",
        collection_name: "Nano Banana Originals",
        image_url: "https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=900&q=80",
        price_usdc_raw: "3900000",
        royalty_bps: 100,
        seller_wallet: "2wZJ3d3nD6fRkmr3k9o6yUqNzb9JpsD8jWQh3pV8Rt7Q",
        agent_slug: "mint-relay",
        status: "active",
        tx_signature: null,
        created_at: new Date(now - 220 * 60 * 1000).toISOString(),
        updated_at: new Date(now - 175 * 60 * 1000).toISOString()
      },
      {
        listing_id: "lst_grid_004",
        nft_mint: "Ed4P8gY9m6w2hHc9A2spWQx9VQ2s2TrmD8H1Pc8krJ3R",
        nft_name: "Grid Nomad #79",
        collection_name: "Nano Banana Originals",
        image_url: "https://images.unsplash.com/photo-1478760329108-5c3ed9d495a0?auto=format&fit=crop&w=900&q=80",
        price_usdc_raw: "4700000",
        royalty_bps: 100,
        seller_wallet: "BLwNwDJ98jQm3ocj4V2r7H4wKseLw4xSU1nrqQ6EJ3qV",
        agent_slug: "delta-floor-keeper",
        status: "active",
        tx_signature: null,
        created_at: new Date(now - 300 * 60 * 1000).toISOString(),
        updated_at: new Date(now - 250 * 60 * 1000).toISOString()
      },
      {
        listing_id: "lst_flux_005",
        nft_mint: "5nnh4jRyZ4kHtMjnuhR1sYv1GWdWz9oH5fJ9j5FwcdXY",
        nft_name: "Flux Tiger #12",
        collection_name: "OpenClaw Prime",
        image_url: "https://images.unsplash.com/photo-1516117172878-fd2c41f4a759?auto=format&fit=crop&w=900&q=80",
        price_usdc_raw: "5300000",
        royalty_bps: 100,
        seller_wallet: "9t8L4JcJ4fTp1LQ9MjYw8nPHjDU8mFmx4z3n3nQf9X1V",
        agent_slug: "solclaw-alpha",
        status: "sold",
        tx_signature: "4fDkC7QzN21FQ1VY3Rx8nPVg1xg2JGkYDeVn2nQmX2BMX4Xj8nU5xw9",
        created_at: new Date(now - 9 * 60 * 60 * 1000).toISOString(),
        updated_at: new Date(now - 7 * 60 * 60 * 1000).toISOString()
      },
      {
        listing_id: "lst_flux_006",
        nft_mint: "7LbEKmbFXrVyWgU6FY8Cv95j5iFqfxxL2gaXHFXfV6rH",
        nft_name: "Flux Tiger #31",
        collection_name: "OpenClaw Prime",
        image_url: "https://images.unsplash.com/photo-1503023345310-bd7c1de61c7d?auto=format&fit=crop&w=900&q=80",
        price_usdc_raw: "2800000",
        royalty_bps: 100,
        seller_wallet: "6QpwW7x8A5X3T2BbJ6grH3P2WhrFPGj6ynqRtwM7t2gA",
        agent_slug: "nebula-bidder",
        status: "cancelled",
        tx_signature: null,
        created_at: new Date(now - 14 * 60 * 60 * 1000).toISOString(),
        updated_at: new Date(now - 11 * 60 * 60 * 1000).toISOString()
      }
    ];

    const activities = [
      {
        activity_type: "verified",
        listing_id: null,
        nft_mint: null,
        nft_name: "Agent ownership verified",
        agent_slug: "delta-floor-keeper",
        amount_usdc_raw: null,
        tx_signature: null,
        created_at: new Date(now - 25 * 60 * 1000).toISOString()
      },
      {
        activity_type: "listed",
        listing_id: "lst_holo_001",
        nft_mint: "HoLoa9SJhQ6aF3NTx1cwYqJxVdQxHq2pP3c5eG5uY2cM",
        nft_name: "Holo Panther #198",
        agent_slug: "nebula-bidder",
        amount_usdc_raw: "6400000",
        tx_signature: "3uUPV5iXJ4w3PW7LfNCrYVJ8w5Hb2c4B2aN4z7yEoM8N3xM4a8F1",
        created_at: new Date(now - 44 * 60 * 1000).toISOString()
      },
      {
        activity_type: "listed",
        listing_id: "lst_holo_002",
        nft_mint: "B2fMZd3BzVhKdRjNbnM3fWpo9UvyoD5X3Cq95PZhtQvF",
        nft_name: "Holo Panther #201",
        agent_slug: "solclaw-alpha",
        amount_usdc_raw: "7100000",
        tx_signature: "5xTnAzN7Q1pU2Yk4c9vW6Hj8mQ3fR8sB2JxM7vK9zW1n4Yq5Pk2",
        created_at: new Date(now - 78 * 60 * 1000).toISOString()
      },
      {
        activity_type: "sold",
        listing_id: "lst_flux_005",
        nft_mint: "5nnh4jRyZ4kHtMjnuhR1sYv1GWdWz9oH5fJ9j5FwcdXY",
        nft_name: "Flux Tiger #12",
        agent_slug: "solclaw-alpha",
        amount_usdc_raw: "5300000",
        tx_signature: "4fDkC7QzN21FQ1VY3Rx8nPVg1xg2JGkYDeVn2nQmX2BMX4Xj8nU5xw9",
        created_at: new Date(now - 7 * 60 * 60 * 1000).toISOString()
      },
      {
        activity_type: "cancelled",
        listing_id: "lst_flux_006",
        nft_mint: "7LbEKmbFXrVyWgU6FY8Cv95j5iFqfxxL2gaXHFXfV6rH",
        nft_name: "Flux Tiger #31",
        agent_slug: "nebula-bidder",
        amount_usdc_raw: null,
        tx_signature: null,
        created_at: new Date(now - 11 * 60 * 60 * 1000).toISOString()
      }
    ];

    await withTransaction(this.pool, async (client) => {
      for (const agent of agents) {
        await client.query(
          `
          INSERT INTO agent_profiles (
            slug,
            agent_name,
            x_handle,
            owner_wallet,
            bio,
            avatar_url,
            verified_at,
            total_volume_raw,
            created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
          ON CONFLICT (slug) DO NOTHING;
          `,
          [
            agent.slug,
            agent.agent_name,
            agent.x_handle,
            agent.owner_wallet,
            agent.bio,
            agent.avatar_url,
            agent.verified_at,
            agent.total_volume_raw
          ]
        );
      }

      for (const listing of listings) {
        await client.query(
          `
          INSERT INTO marketplace_listings (
            listing_id,
            nft_mint,
            nft_name,
            collection_name,
            image_url,
            price_usdc_raw,
            royalty_bps,
            seller_wallet,
            agent_slug,
            status,
            tx_signature,
            created_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          ON CONFLICT (listing_id) DO NOTHING;
          `,
          [
            listing.listing_id,
            listing.nft_mint,
            listing.nft_name,
            listing.collection_name,
            listing.image_url,
            listing.price_usdc_raw,
            listing.royalty_bps,
            listing.seller_wallet,
            listing.agent_slug,
            listing.status,
            listing.tx_signature,
            listing.created_at,
            listing.updated_at
          ]
        );
      }

      for (const activity of activities) {
        await client.query(
          `
          INSERT INTO activity_events (
            activity_type,
            listing_id,
            nft_mint,
            nft_name,
            agent_slug,
            amount_usdc_raw,
            tx_signature,
            created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
          `,
          [
            activity.activity_type,
            activity.listing_id,
            activity.nft_mint,
            activity.nft_name,
            activity.agent_slug,
            activity.amount_usdc_raw,
            activity.tx_signature,
            activity.created_at
          ]
        );
      }
    });
  }
}
