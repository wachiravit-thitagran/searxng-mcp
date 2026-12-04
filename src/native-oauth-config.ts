import { isAbsolute } from "node:path";

export interface NativeOAuthConfig {
  publicOrigin: string;
  resource: string;
  databasePath: string;
  secret: string;
  scopes: string[];
  allowDcr: boolean;
}

const NATIVE_NAMES = [
  "MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL",
  "MCP_HTTP_NATIVE_OAUTH_DB_PATH",
  "MCP_HTTP_NATIVE_OAUTH_SECRET",
  "MCP_HTTP_NATIVE_OAUTH_SCOPES",
  "MCP_HTTP_NATIVE_OAUTH_ALLOW_DCR",
] as const;

function publicOrigin(): string {
  const value = process.env.MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL?.trim();
  let url: URL;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new Error("MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL must be an absolute HTTPS origin.");
  }
  if (url.protocol !== "https:" || !url.hostname || url.pathname !== "/"
    || url.username || url.password || url.search || url.hash) {
    throw new Error("MCP_HTTP_NATIVE_OAUTH_PUBLIC_URL must be an absolute HTTPS origin without credentials, path, query or fragment.");
  }
  return url.origin;
}

export function getNativeOAuthConfig(): NativeOAuthConfig | undefined {
  const mode = process.env.MCP_HTTP_AUTH_MODE?.trim() || "static";
  if (mode !== "native") {
    if (NATIVE_NAMES.some(name => process.env[name] !== undefined)) {
      throw new Error("Native OAuth settings require MCP_HTTP_AUTH_MODE=native.");
    }
    return undefined;
  }
  if (process.env.MCP_HTTP_AUTH_TOKEN !== undefined ||
    ["MCP_HTTP_OAUTH_ISSUER", "MCP_HTTP_OAUTH_JWKS_URL", "MCP_HTTP_OAUTH_RESOURCE", "MCP_HTTP_OAUTH_SCOPES"].some(name => process.env[name] !== undefined)) {
    throw new Error("Native OAuth cannot be mixed with static or external OAuth settings.");
  }
  const secret = process.env.MCP_HTTP_NATIVE_OAUTH_SECRET ?? "";
  if (Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("MCP_HTTP_NATIVE_OAUTH_SECRET requires at least 32 bytes.");
  }
  const databasePath = process.env.MCP_HTTP_NATIVE_OAUTH_DB_PATH?.trim() ?? "";
  if (!isAbsolute(databasePath) || databasePath === "/") {
    throw new Error("MCP_HTTP_NATIVE_OAUTH_DB_PATH must be an absolute file path.");
  }
  const rawScopes = process.env.MCP_HTTP_NATIVE_OAUTH_SCOPES ?? "mcp:tools offline_access";
  const scopes = [...new Set(rawScopes.trim().split(/\s+/).filter(Boolean))];
  if (!scopes.includes("mcp:tools") ||
    scopes.some(scope => !/^[\x21\x23-\x5B\x5D-\x7E]+$/.test(scope))) {
    throw new Error("MCP_HTTP_NATIVE_OAUTH_SCOPES must include mcp:tools and contain valid OAuth scopes.");
  }
  const rawDcr = process.env.MCP_HTTP_NATIVE_OAUTH_ALLOW_DCR?.trim() ?? "false";
  if (!["true", "false"].includes(rawDcr)) {
    throw new Error("MCP_HTTP_NATIVE_OAUTH_ALLOW_DCR must be true or false.");
  }
  const origin = publicOrigin();
  return {
    publicOrigin: origin,
    resource: `${origin}/mcp`,
    databasePath,
    secret,
    scopes,
    allowDcr: rawDcr === "true",
  };
}
