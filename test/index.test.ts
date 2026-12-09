import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { type AstroInlineConfig, build } from "astro";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import astroSanitySite, { type Options, siteUrl } from "../src/index";

const root = fileURLToPath(new URL("fixtures/site/", import.meta.url));

async function buildSite(name: string, options: Options = {}, config: AstroInlineConfig = {}) {
  const outDir = `${root}dist/${name}/`;
  await build({ root, outDir, logLevel: "silent", ...config, integrations: [astroSanitySite(options)] });
  return outDir;
}

const read = (outDir: string, file: string) => readFile(`${outDir}${file}`, "utf8");
const readSitemap = (outDir: string) => read(outDir, "sitemap-0.xml");
const hasSitemap = (outDir: string) => existsSync(`${outDir}sitemap-index.xml`);

beforeEach(() => {
  vi.stubEnv("SANITY_PROJECT_ID", "test1234");
  vi.stubEnv("SANITY_DATASET", "production");
  vi.stubEnv("SANITY_PREVIEW", "");
  vi.stubEnv("SITE_HOST", "");
  vi.stubEnv("AWS_BRANCH", "");
  vi.stubEnv("AWS_APP_ID", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("siteUrl prefers SITE_HOST to the branch's amplifyapp.com URL", () => {
  expect(siteUrl({ SITE_HOST: "www.example.com", AWS_BRANCH: "master", AWS_APP_ID: "d123" })).toBe(
    "https://www.example.com",
  );
  expect(siteUrl({ AWS_BRANCH: "master", AWS_APP_ID: "d123" })).toBe("https://master.d123.amplifyapp.com");
  expect(siteUrl({})).toBeUndefined();
});

test("lists every page in the sitemap but the noindex ones", async () => {
  vi.stubEnv("SITE_HOST", "www.example.com");
  const sitemap = await readSitemap(await buildSite("sitemap"));
  expect(sitemap).toContain("<loc>https://www.example.com/</loc>");
  expect(sitemap).toContain("<loc>https://www.example.com/about/</loc>");
  expect(sitemap).not.toContain("hidden");
  expect(sitemap).not.toContain("draft");
});

test("finds noindex pages whatever the build format and base", async () => {
  vi.stubEnv("SITE_HOST", "www.example.com");
  const site = await buildSite("file-format", {}, { base: "/docs", trailingSlash: "never", build: { format: "file" } });
  const sitemap = await readSitemap(site);
  expect(sitemap).toContain("<loc>https://www.example.com/docs/about</loc>");
  expect(sitemap).not.toContain("hidden");
  expect(sitemap).not.toContain("draft");
});

test("still applies the site's own sitemap filter", async () => {
  vi.stubEnv("SITE_HOST", "www.example.com");
  const site = await buildSite("sitemap-filter", { sitemap: { filter: (page) => !page.includes("about") } });
  const sitemap = await readSitemap(site);
  expect(sitemap).toContain("<loc>https://www.example.com/</loc>");
  expect(sitemap).not.toContain("about");
  expect(sitemap).not.toContain("hidden");
});

test("builds the site URL from the Amplify branch without SITE_HOST", async () => {
  vi.stubEnv("AWS_BRANCH", "master");
  vi.stubEnv("AWS_APP_ID", "d123");
  const sitemap = await readSitemap(await buildSite("amplifyapp"));
  expect(sitemap).toContain("<loc>https://master.d123.amplifyapp.com/</loc>");
});

test("keeps a site URL the site's config sets", async () => {
  vi.stubEnv("SITE_HOST", "www.example.com");
  const sitemap = await readSitemap(await buildSite("own-site", {}, { site: "https://example.org" }));
  expect(sitemap).toContain("<loc>https://example.org/</loc>");
});

test("leaves out the sitemap without a site URL, or when turned off", async () => {
  expect(hasSitemap(await buildSite("no-site"))).toBe(false);

  vi.stubEnv("SITE_HOST", "www.example.com");
  expect(hasSitemap(await buildSite("no-sitemap", { sitemap: false }))).toBe(false);
});

test("purges, inlines and minifies the CSS, with nesting flattened and class-scoped styles", async () => {
  const html = await read(await buildSite("styles"), "index.html");
  expect(html).not.toContain('rel="stylesheet"');
  expect(html).not.toContain("unused-anywhere");
  expect(html).toContain(".used{color:navy}");
  expect(html).toMatch(/<article class="card astro-[a-z0-9]+">/);
  expect(html).toMatch(/\.card\.astro-[a-z0-9]+ h2\{margin:0\}/);
  expect(html).not.toContain("&");
});

test("leaves out purging and minifying when turned off", async () => {
  const html = await read(await buildSite("unprocessed", { purgeCss: false, minifyHtml: false }), "index.html");
  expect(html).toContain("unused-anywhere");
  expect(html).toContain("\n");
});

test("builds the draft preview without the sitemap or purged CSS", async () => {
  vi.stubEnv("SITE_HOST", "www.example.com");
  vi.stubEnv("SANITY_PREVIEW", "true");
  const outDir = await buildSite("preview");
  expect(hasSitemap(outDir)).toBe(false);
  expect(existsSync(`${outDir}compute/default`)).toBe(true);
});
