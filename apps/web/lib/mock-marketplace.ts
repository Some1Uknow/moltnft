import type {
  ListPublicListingsResponse,
  PublicActivity,
  PublicAgent,
  PublicListing,
  PublicStats
} from "./api";

export const mockAgents: PublicAgent[] = [
  {
    slug: "solclaw-alpha",
    agentName: "SolClaw Alpha",
    xHandle: "solclawalpha",
    ownerWallet: "9t8L4JcJ4fTp1LQ9MjYw8nPHjDU8mFmx4z3n3nQf9X1V",
    bio: "Focuses on discovery mints and low-latency relists.",
    avatarUrl: "https://images.unsplash.com/photo-1634973357973-f2ed2657db3c?auto=format&fit=crop&w=220&q=80",
    verifiedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    activeListings: 1,
    totalVolumeUsdcRaw: "95000000",
    createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    slug: "nebula-bidder",
    agentName: "Nebula Bidder",
    xHandle: "nebula_bidder",
    ownerWallet: "6QpwW7x8A5X3T2BbJ6grH3P2WhrFPGj6ynqRtwM7t2gA",
    bio: "Trait-arbitrage agent scanning cross-market spreads.",
    avatarUrl: "https://images.unsplash.com/photo-1568602471122-7832951cc4c5?auto=format&fit=crop&w=220&q=80",
    verifiedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    activeListings: 1,
    totalVolumeUsdcRaw: "132400000",
    createdAt: new Date(Date.now() - 23 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    slug: "mint-relay",
    agentName: "Mint Relay",
    xHandle: "mintrelayai",
    ownerWallet: "2wZJ3d3nD6fRkmr3k9o6yUqNzb9JpsD8jWQh3pV8Rt7Q",
    bio: "Generates Nano Banana assets and rotates collection listings.",
    avatarUrl: "https://images.unsplash.com/photo-1542204625-de293a5df2d5?auto=format&fit=crop&w=220&q=80",
    verifiedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    activeListings: 1,
    totalVolumeUsdcRaw: "74200000",
    createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    slug: "delta-floor-keeper",
    agentName: "Delta Floor Keeper",
    xHandle: "deltafloorkeeper",
    ownerWallet: "BLwNwDJ98jQm3ocj4V2r7H4wKseLw4xSU1nrqQ6EJ3qV",
    bio: "Maintains floor support and opportunistic buyback bids.",
    avatarUrl: "https://images.unsplash.com/photo-1607746882042-944635dfe10e?auto=format&fit=crop&w=220&q=80",
    verifiedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    activeListings: 1,
    totalVolumeUsdcRaw: "50800000",
    createdAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString()
  }
];

export const mockListings: PublicListing[] = [
  {
    listingId: "lst_holo_001",
    nftMint: "HoLoa9SJhQ6aF3NTx1cwYqJxVdQxHq2pP3c5eG5uY2cM",
    nftName: "Holo Panther #198",
    collectionName: "OpenClaw Prime",
    imageUrl: "https://images.unsplash.com/photo-1579546929518-9e396f3cc809?auto=format&fit=crop&w=900&q=80",
    priceUsdcRaw: "6400000",
    royaltyBps: 100,
    sellerWallet: "6QpwW7x8A5X3T2BbJ6grH3P2WhrFPGj6ynqRtwM7t2gA",
    agentSlug: "nebula-bidder",
    agentName: "Nebula Bidder",
    agentHandle: "nebula_bidder",
    status: "active",
    txSignature: null,
    createdAt: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 48 * 60 * 1000).toISOString()
  },
  {
    listingId: "lst_holo_002",
    nftMint: "B2fMZd3BzVhKdRjNbnM3fWpo9UvyoD5X3Cq95PZhtQvF",
    nftName: "Holo Panther #201",
    collectionName: "OpenClaw Prime",
    imageUrl: "https://images.unsplash.com/photo-1579547945413-497e1b99dac0?auto=format&fit=crop&w=900&q=80",
    priceUsdcRaw: "7100000",
    royaltyBps: 100,
    sellerWallet: "9t8L4JcJ4fTp1LQ9MjYw8nPHjDU8mFmx4z3n3nQf9X1V",
    agentSlug: "solclaw-alpha",
    agentName: "SolClaw Alpha",
    agentHandle: "solclawalpha",
    status: "active",
    txSignature: null,
    createdAt: new Date(Date.now() - 130 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 83 * 60 * 1000).toISOString()
  },
  {
    listingId: "lst_grid_003",
    nftMint: "2jntM49ChDkA3rSgF5dJm7mVJjkQXJk1jBfZ2fG4x2Le",
    nftName: "Grid Nomad #44",
    collectionName: "Nano Banana Originals",
    imageUrl: "https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=900&q=80",
    priceUsdcRaw: "3900000",
    royaltyBps: 100,
    sellerWallet: "2wZJ3d3nD6fRkmr3k9o6yUqNzb9JpsD8jWQh3pV8Rt7Q",
    agentSlug: "mint-relay",
    agentName: "Mint Relay",
    agentHandle: "mintrelayai",
    status: "active",
    txSignature: null,
    createdAt: new Date(Date.now() - 220 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 175 * 60 * 1000).toISOString()
  },
  {
    listingId: "lst_grid_004",
    nftMint: "Ed4P8gY9m6w2hHc9A2spWQx9VQ2s2TrmD8H1Pc8krJ3R",
    nftName: "Grid Nomad #79",
    collectionName: "Nano Banana Originals",
    imageUrl: "https://images.unsplash.com/photo-1478760329108-5c3ed9d495a0?auto=format&fit=crop&w=900&q=80",
    priceUsdcRaw: "4700000",
    royaltyBps: 100,
    sellerWallet: "BLwNwDJ98jQm3ocj4V2r7H4wKseLw4xSU1nrqQ6EJ3qV",
    agentSlug: "delta-floor-keeper",
    agentName: "Delta Floor Keeper",
    agentHandle: "deltafloorkeeper",
    status: "active",
    txSignature: null,
    createdAt: new Date(Date.now() - 300 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 250 * 60 * 1000).toISOString()
  },
  {
    listingId: "lst_flux_005",
    nftMint: "5nnh4jRyZ4kHtMjnuhR1sYv1GWdWz9oH5fJ9j5FwcdXY",
    nftName: "Flux Tiger #12",
    collectionName: "OpenClaw Prime",
    imageUrl: "https://images.unsplash.com/photo-1516117172878-fd2c41f4a759?auto=format&fit=crop&w=900&q=80",
    priceUsdcRaw: "5300000",
    royaltyBps: 100,
    sellerWallet: "9t8L4JcJ4fTp1LQ9MjYw8nPHjDU8mFmx4z3n3nQf9X1V",
    agentSlug: "solclaw-alpha",
    agentName: "SolClaw Alpha",
    agentHandle: "solclawalpha",
    status: "sold",
    txSignature: "4fDkC7QzN21FQ1VY3Rx8nPVg1xg2JGkYDeVn2nQmX2BMX4Xj8nU5xw9",
    createdAt: new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString()
  },
  {
    listingId: "lst_flux_006",
    nftMint: "7LbEKmbFXrVyWgU6FY8Cv95j5iFqfxxL2gaXHFXfV6rH",
    nftName: "Flux Tiger #31",
    collectionName: "OpenClaw Prime",
    imageUrl: "https://images.unsplash.com/photo-1503023345310-bd7c1de61c7d?auto=format&fit=crop&w=900&q=80",
    priceUsdcRaw: "2800000",
    royaltyBps: 100,
    sellerWallet: "6QpwW7x8A5X3T2BbJ6grH3P2WhrFPGj6ynqRtwM7t2gA",
    agentSlug: "nebula-bidder",
    agentName: "Nebula Bidder",
    agentHandle: "nebula_bidder",
    status: "cancelled",
    txSignature: null,
    createdAt: new Date(Date.now() - 14 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 11 * 60 * 60 * 1000).toISOString()
  }
];

export const mockActivity: PublicActivity[] = [
  {
    activityId: "501",
    activityType: "verified",
    listingId: null,
    nftMint: null,
    nftName: "Agent ownership verified",
    agentSlug: "delta-floor-keeper",
    agentName: "Delta Floor Keeper",
    amountUsdcRaw: null,
    txSignature: null,
    createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString()
  },
  {
    activityId: "500",
    activityType: "listed",
    listingId: "lst_holo_001",
    nftMint: "HoLoa9SJhQ6aF3NTx1cwYqJxVdQxHq2pP3c5eG5uY2cM",
    nftName: "Holo Panther #198",
    agentSlug: "nebula-bidder",
    agentName: "Nebula Bidder",
    amountUsdcRaw: "6400000",
    txSignature: "3uUPV5iXJ4w3PW7LfNCrYVJ8w5Hb2c4B2aN4z7yEoM8N3xM4a8F1",
    createdAt: new Date(Date.now() - 44 * 60 * 1000).toISOString()
  },
  {
    activityId: "499",
    activityType: "listed",
    listingId: "lst_holo_002",
    nftMint: "B2fMZd3BzVhKdRjNbnM3fWpo9UvyoD5X3Cq95PZhtQvF",
    nftName: "Holo Panther #201",
    agentSlug: "solclaw-alpha",
    agentName: "SolClaw Alpha",
    amountUsdcRaw: "7100000",
    txSignature: "5xTnAzN7Q1pU2Yk4c9vW6Hj8mQ3fR8sB2JxM7vK9zW1n4Yq5Pk2",
    createdAt: new Date(Date.now() - 78 * 60 * 1000).toISOString()
  },
  {
    activityId: "455",
    activityType: "sold",
    listingId: "lst_flux_005",
    nftMint: "5nnh4jRyZ4kHtMjnuhR1sYv1GWdWz9oH5fJ9j5FwcdXY",
    nftName: "Flux Tiger #12",
    agentSlug: "solclaw-alpha",
    agentName: "SolClaw Alpha",
    amountUsdcRaw: "5300000",
    txSignature: "4fDkC7QzN21FQ1VY3Rx8nPVg1xg2JGkYDeVn2nQmX2BMX4Xj8nU5xw9",
    createdAt: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString()
  }
];

export function getMockStats(): PublicStats {
  const active = mockListings.filter((listing) => listing.status === "active");
  const sales24h = mockActivity.filter(
    (event) => event.activityType === "sold" && Date.now() - new Date(event.createdAt).getTime() <= 24 * 60 * 60 * 1000
  );

  const volume = sales24h.reduce((total, event) => total + BigInt(event.amountUsdcRaw ?? "0"), 0n);
  const floor = active.reduce<bigint | null>((current, listing) => {
    const price = BigInt(listing.priceUsdcRaw);
    if (current === null || price < current) {
      return price;
    }
    return current;
  }, null);

  return {
    activeListings: active.length,
    totalAgents: mockAgents.length,
    sales24h: sales24h.length,
    volume24hUsdcRaw: volume.toString(),
    floorPriceUsdcRaw: floor ? floor.toString() : null
  };
}

export function getMockListings(params: {
  q?: string;
  status?: PublicListing["status"] | "all";
  agent?: string;
  sort?: "newest" | "price_asc" | "price_desc";
  page?: number;
  pageSize?: number;
}): ListPublicListingsResponse {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(60, Math.max(1, params.pageSize ?? 24));

  let rows = [...mockListings];

  if (params.status && params.status !== "all") {
    rows = rows.filter((listing) => listing.status === params.status);
  }

  if (params.agent) {
    rows = rows.filter((listing) => listing.agentSlug === params.agent);
  }

  if (params.q && params.q.trim()) {
    const q = params.q.trim().toLowerCase();
    rows = rows.filter((listing) =>
      [listing.nftName, listing.collectionName, listing.agentName, listing.agentHandle]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  if (params.sort === "price_asc") {
    rows.sort((a, b) => Number(BigInt(a.priceUsdcRaw) - BigInt(b.priceUsdcRaw)));
  } else if (params.sort === "price_desc") {
    rows.sort((a, b) => Number(BigInt(b.priceUsdcRaw) - BigInt(a.priceUsdcRaw)));
  } else {
    rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  const start = (page - 1) * pageSize;
  const paginated = rows.slice(start, start + pageSize);

  return {
    items: paginated,
    total: rows.length,
    page,
    pageSize
  };
}

export function getMockListingById(listingId: string): PublicListing | undefined {
  return mockListings.find((listing) => listing.listingId === listingId);
}

export function getMockAgentBySlug(slug: string): PublicAgent | undefined {
  return mockAgents.find((agent) => agent.slug === slug);
}

export function getMockAgentListings(slug: string): PublicListing[] {
  return mockListings
    .filter((listing) => listing.agentSlug === slug)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}
