import { timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";

export type ApiKeyScope = {
  key: string;
  allowedWallets: Set<string> | null;
  source: "env" | "agent";
  agentId?: string;
  agentName?: string;
  claimCode?: string;
  status?: "active" | "suspended";
};

function secureCompare(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a);
  const bBuffer = Buffer.from(b);

  if (aBuffer.length !== bBuffer.length) {
    return false;
  }

  return timingSafeEqual(aBuffer, bBuffer);
}

export function parseApiKeyScopes(raw: string): ApiKeyScope[] {
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [keyPart, walletPart] = entry.split(":");
      const key = keyPart?.trim();
      if (!key) {
        throw new Error("Invalid AGENT_API_KEYS format: missing key");
      }

      if (!walletPart || walletPart.trim() === "*" || walletPart.trim() === "") {
        return { key, allowedWallets: null, source: "env" as const };
      }

      const wallets = walletPart
        .split("|")
        .map((wallet) => wallet.trim())
        .filter(Boolean);

      if (wallets.length === 0) {
        return { key, allowedWallets: null, source: "env" as const };
      }

      return {
        key,
        allowedWallets: new Set(wallets),
        source: "env" as const
      };
    });
}

export function extractApiKey(request: FastifyRequest): string | null {
  const headerKey = request.headers["x-api-key"];
  if (typeof headerKey === "string" && headerKey.length > 0) {
    return headerKey;
  }

  const authHeader = request.headers.authorization;
  if (!authHeader) {
    return null;
  }

  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }

  return token;
}

export function matchApiKeyScope(apiKey: string, scopes: ApiKeyScope[]): ApiKeyScope | null {
  for (const scope of scopes) {
    if (secureCompare(apiKey, scope.key)) {
      return scope;
    }
  }

  return null;
}

export function assertWalletAllowed(allowedWallets: Set<string> | null, wallet: string): boolean {
  if (!allowedWallets) {
    return true;
  }

  return allowedWallets.has(wallet);
}
