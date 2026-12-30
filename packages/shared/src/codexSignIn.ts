export const CODEX_SIGNED_OUT = "Codex could not authenticate.";

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Codex's `codexErrorInfo`: a plain literal, or one member naming a failed connection's status. */
export const isCodexUnauthorized = (info: unknown): boolean => {
  if (info === "unauthorized") return true;
  if (!isRecord(info)) return false;
  return Object.values(info).some(
    (failure) => isRecord(failure) && failure["httpStatusCode"] === 401,
  );
};

export function codexAuthFailureDetail(detail: unknown): boolean {
  const error = isRecord(detail) ? detail["error"] : undefined;
  return isRecord(error) && isCodexUnauthorized(error["codexErrorInfo"]);
}
