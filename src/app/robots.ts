import { SITE } from "../atlas/server";

export default function robots() {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE}/sitemap.xml` };
}
