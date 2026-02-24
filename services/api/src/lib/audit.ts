import { createHmac } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type AuditEvent = {
  action: string;
  actorWallet?: string;
  route: string;
  status: "success" | "rejected" | "error";
  details?: Record<string, unknown>;
};

export function writeSignedAuditEvent(
  filePath: string,
  secret: string,
  event: AuditEvent
): void {
  mkdirSync(dirname(filePath), { recursive: true });

  const payload = {
    timestamp: new Date().toISOString(),
    ...event
  };

  const serialized = JSON.stringify(payload);
  const signature = createHmac("sha256", secret).update(serialized).digest("hex");
  appendFileSync(filePath, `${serialized}\t${signature}\n`);
}
