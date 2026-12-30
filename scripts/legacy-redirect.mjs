// Run after the static export on the legacy Cloudflare Pages project only.
// Keep /transfer/ for opt-in browser storage import and /admin/ for paired devices.
import {writeFile} from "node:fs/promises";

const host = new URL(process.env.CF_PAGES_URL).hostname;
if (!/^(?:[a-z0-9-]+\.)?lochanglab\.pages\.dev$/.test(host)) {
  throw new Error("Only the legacy Pages project may redirect to LOAFIT.");
}
if (process.env.CF_PAGES_BRANCH === "main") {
  const paths = ["/", "/index.html", "/sitemap.xml", "/robots.txt"];
  const rules = paths.map(path => path + " https://loafit.pages.dev" + (path === "/index.html" ? "/" : path) + " 301");
  await writeFile("out/_redirects", rules.join("\n") + "\n", {flag:"wx"});
}
