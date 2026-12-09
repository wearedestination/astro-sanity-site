#!/usr/bin/env node
import { applyRedirects } from "../amplify-redirects";

const [rulesFile = "amplify-redirects.json", branch] = process.argv.slice(2);

const messages = {
  skipped: `Not the production branch; leaving the app's redirects as they are`,
  unchanged: "Redirect rules unchanged; skipping update-app",
  updated: `Applied the redirects in ${rulesFile}`,
};

try {
  console.info(messages[await applyRedirects(rulesFile, { productionBranch: branch })]);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
