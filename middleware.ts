import { authReturnPath } from "./lib/auth-callback";
import { NextResponse, type NextRequest } from "next/server";
import { isProductPage } from "./lib/page-routing";
import { allowedPreview } from "./lib/presentation/preview";
/** Emit an actual 404 before App Router streaming can commit a 200 response. */
export function middleware(request: NextRequest) {
  // Catch a staging artifact accidentally assigned a production alias (or vice versa).
  const environment = process.env.NEXT_PUBLIC_AURYN_ENVIRONMENT;
  const host = request.nextUrl.hostname.toLowerCase();
  if ((environment === "staging" && ["www.auryninvest.com", "auryninvest.com"].includes(host)) ||
      (environment === "production" && host === "staging.auryninvest.com")) {
    return new NextResponse("Deployment mismatch.", {status: 503, headers: {"Cache-Control": "no-store"}});
  }
  const path = request.nextUrl.pathname;
  if (environment === "staging-live") {
    if (host !== "staging.auryninvest.com" || process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "preprod")
      return new NextResponse("Use staging.auryninvest.com for preprod.", {status:403});
    const section = path.split("/")[2];
    const read = ["GET","HEAD","OPTIONS"].includes(request.method);
    if (path.startsWith("/api/") && (["jobs","billing","owner","account-deletion","support","paper-plans"].includes(section) ||
        (!read && path !== "/api/access/visit" && !["ask","analyst","stock-screener","etf-screener","publication-search"].includes(section)))) {
      return NextResponse.json({error:"Live preview is read-only. Use production to make account changes."},{status:403,headers:{"Cache-Control":"no-store"}});
    }
  }
  if (request.method === "GET") {
    const target = authReturnPath(path, request.nextUrl.searchParams);
    if (target) {
      return NextResponse.redirect(new URL(target, request.url), {
        status: 303,
        headers: {
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    }
  }
  // Keep a verified recovery session in its password flow until completion.
  if(request.cookies.has("auryn-password-recovery") && !["/reset-password","/login","/"].includes(path) && isProductPage(path) && !path.startsWith("/auth/")) {
    return NextResponse.redirect(new URL("/reset-password",request.url));
  }
  if (
    path === "/preview/redesign" &&
    allowedPreview(
      request.headers.get("host") || "",
      process.env.AURYN_ENABLE_PREVIEW,
    )
  )
    return NextResponse.next();
  if (
    path.startsWith("/api/") ||
    path === "/api" ||
    path.startsWith("/_next/") ||
    path === "/opengraph-image" ||
    /\.[^/]+$/.test(path) ||
    isProductPage(path)
  )
    return NextResponse.next();
  // Existing redirects are applied by Next before middleware; no user data is reflected in this response.
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Page not found · AURYN</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f7fc;color:#17243b;font:16px system-ui}main{max-width:520px;padding:36px}small{letter-spacing:3px;color:#385cdf;font-weight:700}h1{font-size:42px;letter-spacing:-1px}p{color:#5f6c80;line-height:1.7}a{display:inline-block;background:#385cdf;color:white;padding:13px 20px;border-radius:10px;text-decoration:none;margin-top:14px}</style></head><body><main><small>AURYN · 404</small><h1>This page isn't here.</h1><p>The address may have changed. Return to AURYN to continue your research.</p><a href="/">Back to AURYN</a></main></body></html>`,
    {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
export const config = { matcher: ["/:path*"] };
