/**
 * A failure is put into words here, and nowhere else: the words a writer gave it (a Mate error's
 * `detail`, whose message is empty, else its message, or a thrown string), or the caller's own
 * sentence when the failure carries none. A surface that reads `cause.message` itself behind
 * `instanceof Error` fails the lint t3code/failure-words-owner (design-system §9, Failures and
 * notices).
 */
export function failureWords<Fallback extends string | null | undefined>(
  cause: unknown,
  fallback: Fallback,
): string | Fallback {
  if (typeof cause === "string") return cause.trim() === "" ? fallback : cause;
  if (typeof cause !== "object" || cause === null) return fallback;
  const { detail, message } = cause as { readonly detail?: unknown; readonly message?: unknown };
  if (typeof detail === "string" && detail.trim() !== "") return detail;
  if (typeof message === "string" && message.trim() !== "") return message;
  return fallback;
}
