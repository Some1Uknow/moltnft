import { OPENCLAW_OPENAI_YAML } from "../../../lib/skill-files";

export async function GET() {
  return new Response(OPENCLAW_OPENAI_YAML, {
    headers: {
      "content-type": "text/yaml; charset=utf-8",
      "cache-control": "public, max-age=600"
    }
  });
}
