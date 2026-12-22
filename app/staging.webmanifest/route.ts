import { readFileSync } from "node:fs";
import { join } from "node:path";
export const dynamic = "force-static";
export function GET() {
  const base = JSON.parse(
    readFileSync(join(process.cwd(), "public", "manifest.webmanifest"), "utf8"),
  );
  return Response.json(
    { ...base, name: "AURYN Staging", short_name: "AURYN Stage" },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
