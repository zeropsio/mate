// @effect-diagnostics-next-line nodeBuiltinImport:off -- the fingerprint is a SHA-256 digest.
import * as NodeCrypto from "node:crypto";
import type { ServerProvider } from "@t3tools/contracts";

/**
 * The ChatGPT account Codex's `account/read` named, as a hash: it stays the same as the token
 * refreshes or the plan changes. An API key, Bedrock or Google Cloud names no account.
 */
export const codexAccountFingerprint = (auth: ServerProvider["auth"]): string | null => {
  const email = auth.type === "chatgpt" ? auth.email?.trim().toLowerCase() : undefined;
  if (!email) return null;
  return NodeCrypto.createHash("sha256").update(`chatgpt\0${email}`).digest("hex");
};
