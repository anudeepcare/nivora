import type { MetadataRoute } from "next";
import { isStaging, SITE_URL } from "@/lib/site-metadata";
export default function robots(): MetadataRoute.Robots {
  if (isStaging) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/preview/"] },
    sitemap: SITE_URL + "/sitemap.xml",
    host: SITE_URL,
  };
}
