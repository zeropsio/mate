import { isSessionAuth } from "@zerops/session/session.model";

/**
 * Zerops' session package stores whatever a renewal answers with a 200 over the session it holds,
 * so a cut answer would sign the person out. An answer without a session fails here instead: the
 * package keeps the session and asks again.
 */
export function readingRenewals(transport: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await transport(input, init);
    const url = input instanceof Request ? input.url : String(input);
    if (!response.ok || !url.endsWith("/auth/refresh")) return response;
    const answer: unknown = await response.clone().json();
    if (isSessionAuth(answer)) return response;
    throw new TypeError("Zerops answered a renewal without a session.");
  };
}
