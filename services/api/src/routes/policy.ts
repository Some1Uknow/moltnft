import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { evaluateCosignRequirement } from "../lib/policy.js";

const policyCheckSchema = z.object({
  amountUsdc: z.number().positive()
});

export async function policyRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/policy/cosign-check", async (request) => {
    const payload = policyCheckSchema.parse(request.body);
    const decision = evaluateCosignRequirement(
      payload.amountUsdc,
      app.env.AGENT_COSIGN_THRESHOLD_USDC
    );

    return {
      thresholdUsdc: app.env.AGENT_COSIGN_THRESHOLD_USDC,
      ...decision
    };
  });
}
