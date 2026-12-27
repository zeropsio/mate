/**
 * Why OpenAI turned voice away, read from its error alike when a call is opened, during it and when
 * a key is checked. Its codes: developers.openai.com/api/docs/guides/error-codes.
 */
import type { VoiceLimit, VoiceRefusal } from "@t3tools/contracts";

export interface OpenAiRefusal {
  readonly refusal: Extract<
    VoiceRefusal,
    "key-refused" | "model-refused" | "no-credit" | "too-busy" | "openai-failed"
  >;
  readonly limit?: VoiceLimit;
}

const spent = (limit?: VoiceLimit): OpenAiRefusal => ({
  refusal: "no-credit",
  ...(limit === undefined ? {} : { limit }),
});
const NOT_ALLOWED: OpenAiRefusal = { refusal: "model-refused" };
const BUSY: OpenAiRefusal = { refusal: "too-busy" };
const FAILED: OpenAiRefusal = { refusal: "openai-failed" };

const BY_CODE: Readonly<Record<string, OpenAiRefusal>> = {
  invalid_api_key: { refusal: "key-refused" },
  model_not_found: NOT_ALLOWED,
  missing_scope: NOT_ALLOWED,
  insufficient_permissions: NOT_ALLOWED,
  credit_balance_exhausted: spent("credit"),
  api_key_spend_limit_exceeded: spent("key"),
  project_spend_limit_exceeded: spent("project"),
  organization_spend_limit_exceeded: spent("organization"),
  billing_hard_limit_reached: spent("organization"),
  organization_usage_limit_exceeded: spent("assigned"),
  // Said of any of the above, without which.
  insufficient_quota: spent(),
  billing_not_active: spent(),
  rate_limit_exceeded: BUSY,
  rate_limit_error: BUSY,
  slow_down: BUSY,
  flex_unavailable: BUSY,
  server_is_overloaded: BUSY,
  service_unavailable_error: BUSY,
  responses_validation_failed: FAILED,
  server_error: FAILED,
  session_failed: FAILED,
};

const byCode = (code: unknown): OpenAiRefusal | undefined =>
  typeof code === "string" && Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : undefined;

/** The error's code, else its wider type, else the answer's status; `null` for one not known. */
export function openAiRefusal(error: {
  readonly code?: unknown;
  readonly type?: unknown;
  /** Absent for an error said on a call's line. */
  readonly status?: number;
}): OpenAiRefusal | null {
  const { status } = error;
  const said = byCode(error.code) ?? byCode(error.type);
  if (said !== undefined) return said;
  if (status === 403) return NOT_ALLOWED;
  if (status === 401) return { refusal: "key-refused" };
  if (status === 429 || status === 503) return BUSY;
  return null;
}
