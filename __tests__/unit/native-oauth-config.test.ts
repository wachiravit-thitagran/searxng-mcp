#!/usr/bin/env tsx

import { strict as assert } from "node:assert";
import { fileURLToPath } from "node:url";
import { getNativeOAuthConfig } from "../../src/native-oauth-config.js";
import { testFunction, createTestResults, printTestSummary } from "../helpers/test-utils.js";

const results = createTestResults();
const envKeys = [
  "MCP_HTTP_AUTH_MODE",
  "MCP_HTTP_AUTH_TOKEN",
  "MCP_HTTP_OAUTH_ISSUER",
  "MCP_HTTP_OAUTH_JWKS_URL",
  "MCP_HTTP_OAUTH_RESOURCE",
  "MCP_HTTP_OAUTH_SCOPES",
  "MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL",
  "MCP_HTTP_NATIVE_OAUTH_DB_PATH",
  "MCP_HTTP_NATIVE_OAUTH_SECRET",
  "MCP_HTTP_NATIVE_OAUTH_SCOPES",
  "MCP_HTTP_NATIVE_OAUTH_ALLOW_DCR",
] as const;

function withConfig(changes: Record<string, string | undefined>, action: () => void) {
  const previous = Object.fromEntries(envKeys.map(k => [k, process.env[k]]));
  try {
    for (const key of envKeys) delete process.env[key];
    for (const [key, value] of Object.entries(changes)) if (value !== undefined) process.env[key] = value;
    action();
  } finally {
    for (const key of envKeys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const base = {
  MCP_HTTP_AUTH_MODE: "native",
  MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL: "https://search.example.org",
  MCP_HTTP_NATIVE_OAUTH_DB_PATH: "/var/lib/searxng-mcp/oauth.db",
  MCP_HTTP_NATIVE_OAUTH_SECRET: "example-only-abcdefghijklmnopqrstuvwxyz0123456789",
};

export async function runTests() {
  await testFunction("native OAuth remains disabled by default", () => {
    withConfig({}, () => assert.equal(getNativeOAuthConfig(), undefined));
  }, results);

  await testFunction("native OAuth fails closed on partial settings in other modes", () => {
    withConfig({ MCP_HTTP_NATIVE_OAUTH_SECRET: base.MCP_HTTP_NATIVE_OAUTH_SECRET }, () => {
      assert.throws(getNativeOAuthConfig, /require MCP_HTTP_AUTH_MODE=native/);
    });
  }, results);

  await testFunction("native OAuth creates canonical resource and disables DCR by default", () => {
    withConfig(base, () => {
      const config = getNativeOAuthConfig()!;
      assert.equal(config.publicOrigin, "https://search.example.org");
      assert.equal(config.resource, "https://search.example.org/mcp");
      assert.deepEqual(config.scopes, ["mcp:tools", "offline_access"]);
      assert.equal(config.allowDcr, false);
    });
  }, results);

  await testFunction("native OAuth accepts explicit DCR opt-in", () => {
    withConfig({ ...base, MCP_HTTP_NATIVE_OAUTH_ALLOW_DCR: "true" }, () => {
      assert.equal(getNativeOAuthConfig()!.allowDcr, true);
    });
  }, results);

  await testFunction("native OAuth rejects unsafe origins without disclosing secret values", () => {
    const invalid = ["http://search.example.org", "https://user:pass@search.example.org", "https://search.example.org/anything", "https://search.example.org/?x=1", "https://search.example.org/#fragment"];
    for (const origin of invalid) {
      withConfig({ ...base, MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL: origin }, () => {
        assert.throws(getNativeOAuthConfig, error => error instanceof Error && !error.message.includes(origin));
      });
    }
  }, results);

  await testFunction("native OAuth requires persistent absolute database path", () => {
    for (const path of ["", "relative.db", "/"]) {
      withConfig({ ...base, MCP_HTTP_NATIVE_OAUTH_DB_PATH: path }, () => {
        assert.throws(getNativeOAuthConfig, /absolute file path/);
      });
    }
  }, results);

  await testFunction("native OAuth enforces secret entropy budget and tool scope", () => {
    withConfig({ ...base, MCP_HTTP_NATIVE_OAUTH_SECRET: "too-short" }, () => assert.throws(getNativeOAuthConfig, /at least 32 bytes/));
    withConfig({ ...base, MCP_HTTP_NATIVE_OAUTH_SCOPES: "offline_access" }, () => assert.throws(getNativeOAuthConfig, /mcp:tools/));
  }, results);

  await testFunction("native OAuth forbids mixed authorization modes", () => {
    withConfig({ ...base, MCP_HTTP_AUTH_TOKEN: "never-expose" }, () => assert.throws(getNativeOAuthConfig, /cannot be mixed/));
    withConfig({ ...base, MCP_HTTP_OAUTH_ISSUER: "https://issuer.example.org" }, () => assert.throws(getNativeOAuthConfig, /cannot be mixed/));
  }, results);

  printTestSummary(results, "Native OAuth Configuration");
  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runTests().then(result => process.exit(result.failed ? 1 : 0));
}
