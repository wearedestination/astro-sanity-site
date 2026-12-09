import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sitemap, { type SitemapOptions } from "@astrojs/sitemap";
import minifyHtml, { type Options as MinifyHtmlOptions } from "@destination/astro-minify-html";
import purgeCss, { type Options as PurgeCssOptions } from "@destination/astro-purge-css";
import sanityPreview, { isPreviewBuild, type Options as PreviewOptions } from "@destination/astro-sanity-preview";
import sanity, { type IntegrationOptions as SanityOptions } from "@sanity/astro";
import type { AstroIntegration } from "astro";

export interface Options {
  /**
   * Passed to @sanity/astro, over the defaults: `SANITY_PROJECT_ID` and
   * `SANITY_DATASET` from the environment, `apiVersion`, and `useCdn: false`.
   */
  sanity?: SanityOptions;
  /** Passed to @destination/astro-sanity-preview. */
  preview?: PreviewOptions;
  /**
   * Passed to @astrojs/sitemap, or `false` to leave it out. Pages with a
   * `noindex` robots meta tag are always left out.
   */
  sitemap?: SitemapOptions | false;
  /** Passed to @destination/astro-purge-css, or `false` to leave it out. */
  purgeCss?: PurgeCssOptions | false;
  /** Passed to @destination/astro-minify-html, or `false` to leave it out. */
  minifyHtml?: MinifyHtmlOptions | false;
}

const NAME = "@destination/astro-sanity-site";

/** The Sanity API version sites query unless they pass their own. */
export const apiVersion = "2026-09-21";

/**
 * The site's canonical URL on Amplify: `SITE_HOST`, set on the
 * Amplify app once the site has a custom domain, or else the branch's
 * amplifyapp.com URL. Undefined outside Amplify.
 */
export function siteUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const { SITE_HOST, AWS_BRANCH, AWS_APP_ID } = env;
  if (SITE_HOST) {
    return `https://${SITE_HOST}`;
  }
  if (AWS_BRANCH && AWS_APP_ID) {
    return `https://${AWS_BRANCH}.${AWS_APP_ID}.amplifyapp.com`;
  }
  return undefined;
}

// Matches the tag in either attribute order and with or without quotes.
const noIndexMeta = /<meta(?=[^>]*\bname="?robots\b)(?=[^>]*\bcontent="[^"]*\bnoindex\b)[^>]*>/i;

// A page's path without its trailing slash, whatever `build.format` and
// `trailingSlash` are: `/about/` and `/about` both become `/about`.
const normalise = (pathname: string) => pathname.replace(/(\/index)?(\.html)?\/?$/, "") || "/";

async function noIndexPaths(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".html")) {
      continue;
    }
    const file = path.join(entry.parentPath, entry.name);
    if (noIndexMeta.test(await readFile(file, "utf8"))) {
      paths.push(normalise(`/${path.relative(dir, file).split(path.sep).join("/")}`));
    }
  }
  return paths;
}

/**
 * The build setup Destination's Astro and Sanity sites share. Adds
 * @sanity/astro, @destination/astro-sanity-preview, @astrojs/sitemap,
 * @destination/astro-purge-css and @destination/astro-minify-html, and sets:
 *
 * - `site`, from {@link siteUrl}, unless the site's config sets one.
 * - `scopedStyleStrategy: "class"`.
 * - `vite.build.cssTarget` to browsers that predate CSS nesting, so Lightning
 *   CSS flattens it. Astro builds with `target: "esnext"`, which Vite would
 *   otherwise use for CSS too.
 *
 * The draft preview (`SANITY_PREVIEW=true`) is a server build that only opens
 * in the Studio, so it has no sitemap and its CSS isn't purged.
 */
export default function astroSanitySite(options: Options = {}): AstroIntegration {
  const preview = options.preview?.enabled ?? isPreviewBuild();
  let noIndex = new Set<string>();
  let base = "/";

  return {
    name: NAME,
    hooks: {
      "astro:config:setup": ({ config, updateConfig }) => {
        const site = config.site ?? siteUrl();
        const sitemapOptions = options.sitemap === false ? undefined : (options.sitemap ?? {});

        const integrations: (AstroIntegration | false | undefined)[] = [
          sanity({
            projectId: process.env.SANITY_PROJECT_ID,
            dataset: process.env.SANITY_DATASET,
            // Builds are triggered by publishing, so read straight from the API
            // rather than a CDN copy that may lag behind by a minute.
            useCdn: false,
            apiVersion,
            ...options.sanity,
          }),
          sanityPreview({ ...options.preview, enabled: preview }),
          site !== undefined &&
            !preview &&
            sitemapOptions &&
            sitemap({
              ...sitemapOptions,
              filter: (page) => {
                const pathname = decodeURI(new URL(page).pathname).slice(base.length - 1);
                // oxlint-disable-next-line unicorn/no-array-callback-reference -- the sitemap's filter, not Array#filter
                return !noIndex.has(normalise(pathname)) && (sitemapOptions.filter?.(page) ?? true);
              },
            }),
          // Purges against the built HTML, which only a static build has.
          // Small enough to inline: a linked stylesheet costs a render-blocking
          // request on every first visit, which outweighs caching it at this
          // size.
          !preview && options.purgeCss !== false && purgeCss({ inlineLimit: 12 * 1024, ...options.purgeCss }),
          // Added last, after anything the site lists, so it minifies what the
          // other integrations add to the pages.
          options.minifyHtml !== false && minifyHtml(options.minifyHtml || {}),
        ];

        updateConfig({
          ...(site !== undefined && { site }),
          scopedStyleStrategy: "class",
          vite: {
            build: {
              cssTarget: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"],
            },
          },
          integrations: integrations.filter((integration) => integration !== false && integration !== undefined),
        });
      },
      "astro:config:done": ({ config }) => {
        base = config.base.endsWith("/") ? config.base : `${config.base}/`;
      },
      // Runs before @astrojs/sitemap's, which Astro runs after this
      // integration as it was added by this one, and before
      // @destination/astro-minify-html's.
      "astro:build:done": async ({ dir }) => {
        noIndex = new Set(await noIndexPaths(fileURLToPath(dir)));
      },
    },
  };
}
