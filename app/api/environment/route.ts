import { deploymentFor } from "@/lib/deployment";
export const dynamic = "force-dynamic";
export function GET() {
  const headers = { "Cache-Control": "private, no-store, max-age=0" };
  try {
    const result = deploymentFor(process.env);
    if (result.environment === process.env.NEXT_PUBLIC_AURYN_ENVIRONMENT)
      return Response.json(result, { headers });
  } catch {
    // The build log contains the configuration diagnostic. Never expose it.
  }
  return Response.json(
    { error: "Deployment configuration unavailable." },
    { status: 503, headers },
  );
}
