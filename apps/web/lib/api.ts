import {
  getMockAgentBySlug,
  getMockAgentListings,
  getMockListings,
  getMockListingById,
  getMockStats,
  mockActivity,
  mockAgents
} from "./mock-marketplace";

export type PublicListing = {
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
  status: "active" | "sold" | "cancelled";
  txSignature: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicAgent = {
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

export type PublicActivity = {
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

export type PublicStats = {
  activeListings: number;
  totalAgents: number;
  sales24h: number;
  volume24hUsdcRaw: string;
  floorPriceUsdcRaw: string | null;
};

export type ListPublicListingsResponse = {
  items: PublicListing[];
  total: number;
  page: number;
  pageSize: number;
};

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.MOLTNFT_API_URL ?? "http://localhost:8787";

async function fetchFromApi<T>(path: string): Promise<T> {
  const response = await fetch(`${DEFAULT_API_BASE}${path}`, {
    next: {
      revalidate: 20
    }
  });

  if (!response.ok) {
    throw new Error(`API request failed for ${path} (${response.status})`);
  }

  return (await response.json()) as T;
}

function buildListingsPath(params: {
  q?: string;
  status?: "active" | "sold" | "cancelled" | "all";
  agent?: string;
  sort?: "newest" | "price_asc" | "price_desc";
  page?: number;
  pageSize?: number;
}): string {
  const query = new URLSearchParams();

  if (params.q) {
    query.set("q", params.q);
  }

  if (params.status) {
    query.set("status", params.status);
  }

  if (params.agent) {
    query.set("agent", params.agent);
  }

  if (params.sort) {
    query.set("sort", params.sort);
  }

  if (params.page) {
    query.set("page", String(params.page));
  }

  if (params.pageSize) {
    query.set("pageSize", String(params.pageSize));
  }

  const serialized = query.toString();
  return serialized ? `/v1/public/listings?${serialized}` : "/v1/public/listings";
}

export async function getPublicStats(): Promise<PublicStats> {
  try {
    return await fetchFromApi<PublicStats>("/v1/public/stats");
  } catch {
    return getMockStats();
  }
}

export async function getPublicListings(params: {
  q?: string;
  status?: "active" | "sold" | "cancelled" | "all";
  agent?: string;
  sort?: "newest" | "price_asc" | "price_desc";
  page?: number;
  pageSize?: number;
}): Promise<ListPublicListingsResponse> {
  try {
    return await fetchFromApi<ListPublicListingsResponse>(buildListingsPath(params));
  } catch {
    return getMockListings(params);
  }
}

export async function getPublicListing(listingId: string): Promise<PublicListing | null> {
  try {
    return await fetchFromApi<PublicListing>(`/v1/public/listings/${encodeURIComponent(listingId)}`);
  } catch {
    return getMockListingById(listingId) ?? null;
  }
}

export async function getPublicAgents(): Promise<PublicAgent[]> {
  try {
    return await fetchFromApi<PublicAgent[]>("/v1/public/agents");
  } catch {
    return mockAgents;
  }
}

export async function getPublicAgent(slug: string): Promise<{ agent: PublicAgent; listings: PublicListing[] } | null> {
  try {
    return await fetchFromApi<{ agent: PublicAgent; listings: PublicListing[] }>(
      `/v1/public/agents/${encodeURIComponent(slug)}`
    );
  } catch {
    const agent = getMockAgentBySlug(slug);
    if (!agent) {
      return null;
    }

    return {
      agent,
      listings: getMockAgentListings(slug)
    };
  }
}

export async function getPublicActivity(limit = 50): Promise<PublicActivity[]> {
  try {
    return await fetchFromApi<PublicActivity[]>(`/v1/public/activity?limit=${limit}`);
  } catch {
    return mockActivity.slice(0, limit);
  }
}
