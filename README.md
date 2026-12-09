# Astro Sanity Site

Astro integration with the build setup that Destination's Astro and Sanity sites share, for sites hosted on AWS
Amplify, and a command that applies their redirects to the Amplify app (see [Redirects](#redirects)). The
integration adds these integrations, configured for those sites:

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

## Redirects

Amplify keeps redirects in the app's settings rather than reading a file, so `amplify-redirects` applies them from
the build. It reads the site's own rules from a JSON file, in the form `aws amplify update-app --custom-rules`
takes, and puts redirects between the site's hosts in front of them, from these environment variables:

| Variable                                  | Redirect                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `REDIRECT_HOST_FROM` / `REDIRECT_HOST_TO` | Between the domain and `www`, when the site is served on both            |
| `REDIRECT_HOSTS`                          | From each of these comma-separated hosts to `SITE_HOST`                  |
| `SITE_HOST`                               | From the branch's amplifyapp.com URL, unless `KEEP_BRANCH_DOMAIN` is set |

`KEEP_BRANCH_DOMAIN` is for a site whose domain is set up before it launches while a staff sign-in gateway, which
reaches the branch on its amplifyapp.com URL, serves it. Domain redirects use bare origins: Amplify appends the path
itself and ignores a domain source that has one.

Run it from `postBuild`, with the rules file's path relative to the app root:

```yaml
postBuild:
  commands:
    - pnpm exec amplify-redirects ../../amplify-redirects.json
```

It only updates the app from the production branch, `master` unless a second argument names another, since rules
are app-wide. It sets them with the AWS CLI, which Amplify's build image has, using the app's service role, which
needs `amplify:UpdateApp`. The rules last applied are kept in `.amplify-cache/redirects.json` beside the rules file,
and the update is skipped when they haven't changed. Add that directory to the build spec's `cache.paths`, which
are relative to the repository root.

## Contributing

See [CONTRIBUTING.md](.github/CONTRIBUTING.md) for development and release steps.

## License

MIT
