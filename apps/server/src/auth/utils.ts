// @effect-diagnostics-next-line nodeBuiltinImport:off -- Effect's Crypto has no createHmac or timingSafeEqual.
import * as NodeCrypto from "node:crypto";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Result from "effect/Result";

const SESSION_COOKIE_NAME = "t3_session";

/**
 * Cookies are scoped by host but *not* by port, so any two servers that can be
 * live on one hostname at once need separate names — otherwise the second
 * clobbers the first's session and both sides see "Invalid session token
 * signature" until someone clears cookies by hand.
 *
 * Dev servers (`devUrl` set) qualify: several run at a time across worktrees.
 *
 * Hosted deployments keep the stable production name: their public port can
 * change between releases, and scoping it would log every user out.
 */
export function resolveSessionCookieName(input: {
  readonly port: number;
  readonly host: string | undefined;
  readonly instanceKey: string;
  readonly development: boolean;
}): string {
  if (!input.development && isRemoteReachableHost(input.host)) {
    return SESSION_COOKIE_NAME;
  }

  // Cookies are scoped by host, not port. Loopback development servers need an
  // instance-specific name or parallel agents overwrite each other's session,
  // and a server that later reuses the port receives a token signed elsewhere.
  const instanceHash = NodeCrypto.createHash("sha256")
    .update(input.instanceKey)
    .digest("hex")
    .slice(0, 12);
  return `${SESSION_COOKIE_NAME}_${input.port}_${instanceHash}`;
}

export function isRemoteReachableHost(host: string | undefined): boolean {
  if (host === "0.0.0.0" || host === "::" || host === "[::]") {
    return true;
  }
  if (!host || host.length === 0) {
    return false;
  }
  return !(
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host.startsWith("127.")
  );
}

export function base64UrlEncode(input: string | Uint8Array): string {
  return typeof input === "string"
    ? Base64Url.encode(new TextEncoder().encode(input))
    : Base64Url.encode(input);
}

export function base64UrlDecodeUtf8(input: string): string {
  return Result.getOrThrow(Base64Url.decodeString(input));
}

export function signPayload(payload: string, secret: Uint8Array): string {
  return NodeCrypto.createHmac("sha256", Buffer.from(secret)).update(payload).digest("base64url");
}

export function timingSafeEqualBase64Url(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "base64url");
  const rightBuffer = Buffer.from(right, "base64url");
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return NodeCrypto.timingSafeEqual(leftBuffer, rightBuffer);
}
