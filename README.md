# Astro Sanity Site

Astro integration with the build setup that Destination's Astro and Sanity sites share, for sites hosted on AWS
Amplify. It adds these integrations, configured for those sites:

- [@sanity/astro](https://github.com/sanity-io/sanity-astro), reading `SANITY_PROJECT_ID` and `SANITY_DATASET`
  from the environment. It queries the API rather than the CDN, since publishing in Sanity triggers the build and
  the CDN may lag behind by a minute.
- [@destination/astro-sanity-preview](https://github.com/wearedestination/astro-sanity-preview), for Sanity draft
  previews.
- [@astrojs/sitemap](https://docs.astro.build/en/guides/integrations-guide/sitemap/), leaving out every page whose
  built HTML has a `noindex` robots meta tag, whatever set it.
- [@destination/astro-purge-css](https://github.com/wearedestination/astro-purge-css), inlining stylesheets of
  12 KiB or less gzipped.
- [@destination/astro-minify-html](https://github.com/wearedestination/astro-minify-html), after every other
  integration.

It also sets:

- `site` to `https://<SITE_HOST>`, an environment variable to set on the Amplify app once the site has a custom
  domain, or else the branch's amplifyapp.com URL. A `site` in the site's own config takes precedence. Outside Amplify there's no
  `site`, and so no sitemap.
- `scopedStyleStrategy: "class"`.
- `vite.build.cssTarget` to browsers that predate CSS nesting, so Lightning CSS flattens nested CSS. Astro builds
  with `target: "esnext"`, which Vite otherwise uses for CSS too, and would ship nesting as written.

The draft preview build (`SANITY_PREVIEW=true`) is a server build that only opens in the Studio, so it has no
sitemap and its CSS isn't purged.

## Installation

```console
pnpm add @destination/astro-sanity-site @destination/astro-sanity-preview @sanity/astro
```

The site imports from @destination/astro-sanity-preview and @sanity/astro itself, so they're peer dependencies.

## Usage

```js
// astro.config.mjs
import { fileURLToPath } from "node:url";
import astroSanitySite from "@destination/astro-sanity-site";
import { defineConfig } from "astro/config";

process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));

export default defineConfig({
  integrations: [
    astroSanitySite({
      purgeCss: {
        // Attributes the site's scripts toggle.
        dynamicAttributes: ["hidden", "aria-invalid"],
      },
    }),
  ],
});
```

Each option is passed to the integration it names, over the defaults above. `sitemap`, `purgeCss` and `minifyHtml`
also take `false`, which leaves that integration out.

| Option       | Passed to                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------- |
| `sanity`     | [@sanity/astro](https://github.com/sanity-io/sanity-astro#usage)                              |
| `preview`    | [@destination/astro-sanity-preview](https://github.com/wearedestination/astro-sanity-preview) |
| `sitemap`    | [@astrojs/sitemap](https://docs.astro.build/en/guides/integrations-guide/sitemap/)            |
| `purgeCss`   | [@destination/astro-purge-css](https://github.com/wearedestination/astro-purge-css)           |
| `minifyHtml` | [@destination/astro-minify-html](https://github.com/wearedestination/astro-minify-html)       |

A `sitemap.filter` of the site's own applies alongside the `noindex` check.

The package also exports `apiVersion`, the Sanity API version it queries, and `siteUrl()`, which works out the
site's URL from the environment.

## Contributing

See [CONTRIBUTING.md](.github/CONTRIBUTING.md) for development and release steps.

## License

MIT
