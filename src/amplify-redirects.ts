import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

/** An Amplify custom rule, as `aws amplify update-app --custom-rules` takes it. */
export interface Rule {
  source: string;
  target: string;
  status?: string;
  condition?: string;
}

const redirect = (host: string, target: string): Rule => ({
  source: `https://${host}`,
  target: `https://${target}`,
  status: "301",
});

/**
 * The app's custom rules: the site's own, with the redirects between its
 * hosts in front. Domain redirects use bare origins: Amplify appends the path
 * itself and ignores a domain source that has one.
 *
 * - `REDIRECT_HOST_FROM` to `REDIRECT_HOST_TO`, between the domain and www
 *   when the site is served on both.
 * - Each of `REDIRECT_HOSTS` to `SITE_HOST`.
 * - The branch's amplifyapp.com URL to `SITE_HOST`, unless
 *   `KEEP_BRANCH_DOMAIN` is set: a staff sign-in gateway reaches the branch on
 *   that URL while it serves the site before launch.
 */
export function redirectRules(siteRules: Rule[], env: NodeJS.ProcessEnv = process.env): Rule[] {
  const {
    REDIRECT_HOST_FROM: from,
    REDIRECT_HOST_TO: to,
    REDIRECT_HOSTS: hosts = "",
    SITE_HOST: site,
    KEEP_BRANCH_DOMAIN: keep,
    AWS_BRANCH: branch,
    AWS_APP_ID: app,
  } = env;

  const rules = [...siteRules];
  if (from && to) {
    rules.unshift(redirect(from, to));
  }
  if (site) {
    for (const host of hosts.split(",").filter(Boolean)) {
      rules.unshift(redirect(host, site));
    }
    if (!keep && branch && app) {
      rules.unshift(redirect(`${branch}.${app}.amplifyapp.com`, site));
    }
  }
  return rules;
}

export type UpdateApp = (appId: string, region: string | undefined, rules: string) => Promise<void>;

/** Sets the app's custom rules with the AWS CLI, which Amplify's build image has. */
export const awsUpdateApp: UpdateApp = async (appId, region, rules) => {
  const args = ["amplify", "update-app", "--app-id", appId, "--custom-rules", rules, "--query", "app.appId"];
  await promisify(execFile)("aws", [...args, "--output", "text", ...(region ? ["--region", region] : [])]);
};

/**
 * Applies {@link redirectRules} to the Amplify app from its production build.
 * Rules are app-wide, so other branches leave them alone. The rules last
 * applied are kept in `.amplify-cache/redirects.json` beside the rules file,
 * for Amplify's build cache to keep, and the update is skipped when they
 * haven't changed.
 */
export async function applyRedirects(
  rulesFile: string,
  { env = process.env, productionBranch = "master", updateApp = awsUpdateApp } = {},
): Promise<"skipped" | "unchanged" | "updated"> {
  if (env.AWS_BRANCH !== productionBranch) {
    return "skipped";
  }
  if (!env.AWS_APP_ID) {
    throw new Error("AWS_APP_ID isn't set: redirects are applied from an Amplify build");
  }

  const siteRules = JSON.parse(await readFile(rulesFile, "utf8")) as Rule[];
  const rules = JSON.stringify(redirectRules(siteRules, env));
  const cache = path.join(path.dirname(rulesFile), ".amplify-cache", "redirects.json");
  if ((await readFile(cache, "utf8").catch(() => {})) === rules) {
    return "unchanged";
  }

  await updateApp(env.AWS_APP_ID, env.AWS_REGION, rules);
  await mkdir(path.dirname(cache), { recursive: true });
  await writeFile(cache, rules);
  return "updated";
}
