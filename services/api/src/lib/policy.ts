export type PolicyDecision = {
  requiresCosign: boolean;
  reason?: string;
};

export function evaluateCosignRequirement(
  amountUsdc: number,
  thresholdUsdc: number
): PolicyDecision {
  if (amountUsdc > thresholdUsdc) {
    return {
      requiresCosign: true,
      reason: `Action value ${amountUsdc} USDC exceeds ${thresholdUsdc} USDC threshold`
    };
  }

  return { requiresCosign: false };
}
