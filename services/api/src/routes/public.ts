import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";

const listingsQuerySchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["active", "sold", "cancelled", "all"]).default("active"),
  agent: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24)
});

const activityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

const agentListingsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(60).default(24)
});

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/public/stats", async () => {
    return app.store.getPublicStats();
  });

  app.get("/v1/public/listings", async (request) => {
    const query = listingsQuerySchema.parse(request.query ?? {});

    return app.store.listPublicListings({
      q: query.q,
      status: query.status,
      agentSlug: query.agent,
      sort: query.sort,
      page: query.page,
      pageSize: query.pageSize
    });
  });

  app.get("/v1/public/listings/:listingId", async (request) => {
    const params = z.object({ listingId: z.string().min(2).max(200) }).parse(request.params);
    const listing = await app.store.getPublicListing(params.listingId);

    if (!listing) {
      throw new ApiError(404, "LISTING_NOT_FOUND", "Listing not found");
    }

    return listing;
  });

  app.get("/v1/public/agents", async () => {
    return app.store.listPublicAgents();
  });

  app.get("/v1/public/agents/:slug", async (request) => {
    const params = z.object({ slug: z.string().min(2).max(120) }).parse(request.params);
    const query = agentListingsQuerySchema.parse(request.query ?? {});

    const agent = await app.store.getPublicAgent(params.slug);
    if (!agent) {
      throw new ApiError(404, "AGENT_NOT_FOUND", "Agent not found");
    }

    const listings = await app.store.listPublicAgentListings(params.slug, query.limit);

    return {
      agent,
      listings
    };
  });

  app.get("/v1/public/activity", async (request) => {
    const query = activityQuerySchema.parse(request.query ?? {});
    return app.store.listPublicActivity(query.limit);
  });
}
