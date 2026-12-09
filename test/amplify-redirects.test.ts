import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, test, vi } from "vitest";
import { applyRedirects, redirectRules } from "../src/amplify-redirects";

const siteRules = [{ source: "/<*>", target: "/404.html", status: "404-200" }];
const amplify = { AWS_BRANCH: "master", AWS_APP_ID: "d123" };

async function rulesFile() {
  const dir = await mkdtemp(path.join(tmpdir(), "amplify-redirects-"));
  const file = path.join(dir, "amplify-redirects.json");
  await writeFile(file, JSON.stringify(siteRules));
  return file;
}

describe("redirectRules", () => {
  test("puts the host redirects in front of the site's rules", () => {
    const rules = redirectRules(siteRules, {
      ...amplify,
      SITE_HOST: "www.example.com",
      REDIRECT_HOST_FROM: "example.com",
      REDIRECT_HOST_TO: "www.example.com",
      REDIRECT_HOSTS: "example-old.org,www.example-old.org",
    });
    expect(rules).toEqual([
      { source: "https://master.d123.amplifyapp.com", target: "https://www.example.com", status: "301" },
      { source: "https://www.example-old.org", target: "https://www.example.com", status: "301" },
      { source: "https://example-old.org", target: "https://www.example.com", status: "301" },
      { source: "https://example.com", target: "https://www.example.com", status: "301" },
      ...siteRules,
    ]);
  });

  test("keeps the branch's amplifyapp.com URL when KEEP_BRANCH_DOMAIN is set", () => {
    const rules = redirectRules(siteRules, { ...amplify, SITE_HOST: "www.example.com", KEEP_BRANCH_DOMAIN: "true" });
    expect(rules).toEqual(siteRules);
  });

  test("adds no host redirects without a custom domain", () => {
    expect(redirectRules(siteRules, { ...amplify, REDIRECT_HOSTS: "example-old.org" })).toEqual(siteRules);
  });
});

describe("applyRedirects", () => {
  test("updates the app, then skips the update while the rules are unchanged", async () => {
    const file = await rulesFile();
    const updateApp = vi.fn(async () => {});
    const env = { ...amplify, AWS_REGION: "eu-west-2", SITE_HOST: "www.example.com" };

    expect(await applyRedirects(file, { env, updateApp })).toBe("updated");
    const expected = JSON.stringify(redirectRules(siteRules, env));
    expect(updateApp).toHaveBeenCalledWith("d123", "eu-west-2", expected);
    const cache = path.join(path.dirname(file), ".amplify-cache/redirects.json");
    expect(await readFile(cache, "utf8")).toBe(expected);

    expect(await applyRedirects(file, { env, updateApp })).toBe("unchanged");
    expect(await applyRedirects(file, { env: { ...env, SITE_HOST: "example.com" }, updateApp })).toBe("updated");
    expect(updateApp).toHaveBeenCalledTimes(2);
  });

  test("leaves the rules alone outside the production branch", async () => {
    const updateApp = vi.fn(async () => {});
    const env = { ...amplify, AWS_BRANCH: "pr-12" };
    expect(await applyRedirects(await rulesFile(), { env, updateApp })).toBe("skipped");
    expect(await applyRedirects(await rulesFile(), { env, productionBranch: "pr-12", updateApp })).toBe("updated");
    expect(updateApp).toHaveBeenCalledTimes(1);
  });

  test("fails outside Amplify on the production branch", async () => {
    await expect(applyRedirects(await rulesFile(), { env: { AWS_BRANCH: "master" } })).rejects.toThrow("AWS_APP_ID");
  });
});

// Runs the built command, which `npm test` builds first.
test("the command calls the AWS CLI with the rules", async () => {
  const file = await rulesFile();
  const bin = path.dirname(file);
  // A stand-in for the AWS CLI that records its arguments.
  await writeFile(path.join(bin, "aws"), `#!/bin/sh\nprintf '%s\\n' "$@" > "${bin}/aws-args"\n`, { mode: 0o755 });

  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL("../dist/bin/amplify-redirects.mjs", import.meta.url)), file],
    { env: { ...process.env, ...amplify, AWS_REGION: "eu-west-2", PATH: `${bin}:${process.env.PATH}` } },
  );
  expect(stdout).toContain("Applied the redirects");
  const recorded = await readFile(path.join(bin, "aws-args"), "utf8");
  const args = recorded.trim().split("\n");
  expect(args).toEqual([
    "amplify",
    "update-app",
    "--app-id",
    "d123",
    "--custom-rules",
    JSON.stringify(siteRules),
    "--query",
    "app.appId",
    "--output",
    "text",
    "--region",
    "eu-west-2",
  ]);
});
