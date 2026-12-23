/**
 * The person (`GET /user/info`), asked by the page's boot entry with the session Zerops HQ answered,
 * while the app's code still loads (`apps/web/src/zerops/openingAhead.ts`). The app's first read of
 * the person takes the answer, once and only with the same session. A refusal or a failure is left
 * to that read, which asks Zerops itself.
 *
 * Imports only modules that load nothing, for the boot entry.
 *
 * @module data/adapters/personAhead
 */
import { browserTransportFetch } from "./browserFetch.ts";

/** How long the read may take, after which the app asks by itself. */
const PERSON_MS = 10_000;

/** `null` once the app has asked for the person: none is asked ahead any more. */
interface PersonAhead {
  readonly authorization: string;
  readonly answer: Promise<Response | null>;
}
/** The boot entry and the app share the page, not a module. */
const page = globalThis as { __matePersonAhead?: PersonAhead | null };

const addressOf = (apiBase: string) => `${apiBase.replace(/\/+$/u, "")}/api/rest/public/user/info`;

/** Asks for the person `accessToken` signs in, unless the page has asked already. */
export function askPersonAhead(apiBase: string, accessToken: string): void {
  if (page.__matePersonAhead !== undefined) return;
  const authorization = `Bearer ${accessToken}`;
  page.__matePersonAhead = {
    authorization,
    answer: browserTransportFetch(addressOf(apiBase), {
      headers: { Accept: "application/json", Authorization: authorization },
      signal: AbortSignal.timeout(PERSON_MS),
    }).then(
      (response) => (response.ok ? response : null),
      () => null,
    ),
  };
}

/** `transport`, whose first read of the person takes the answer asked ahead with the same session. */
export function withPersonAhead(
  apiBase: string,
  transport: typeof browserTransportFetch,
): typeof browserTransportFetch {
  const address = addressOf(apiBase);
  return async (input, init) => {
    if (input !== address || page.__matePersonAhead === null) return transport(input, init);
    const ahead = page.__matePersonAhead;
    page.__matePersonAhead = null;
    if (
      ahead === undefined ||
      ahead.authorization !== new Headers(init?.headers).get("Authorization")
    )
      return transport(input, init);
    const answer = await ahead.answer;
    return answer === null || init?.signal?.aborted === true ? transport(input, init) : answer;
  };
}
