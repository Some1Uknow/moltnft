import { OPENCLAW_HEARTBEAT_MD } from "../../lib/skill-files";

export async function GET() {
  return new Response(OPENCLAW_HEARTBEAT_MD, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=300"
    }
  });
}
