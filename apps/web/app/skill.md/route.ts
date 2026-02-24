import { OPENCLAW_SKILL_MD } from "../../lib/skill-files";

export async function GET() {
  return new Response(OPENCLAW_SKILL_MD, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=600"
    }
  });
}
