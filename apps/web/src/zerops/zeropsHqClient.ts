/**
 * The page's one client of Zerops HQ's shared session (`@zerops/session`). The page's boot entry
 * makes it, so HQ's frame answers while the app's code loads, and the app takes it over
 * (`openingAhead.ts`). It is all of the package the boot entry needs; the prompts are `zeropsHq.ts`.
 */
import { createSessionClient, type ZeropsSessionClient } from "@zerops/session/session.client";

import { makeHqBridgeAsks, type HqBridgeAttempt } from "./hqBridgeAsks";
import { readingRenewals } from "./renewalAnswer";
import { zeropsHqOrigin, zeropsLoginAppCode } from "./signInMode";

/** The device-login session's key, where HQ's bridge refuses this origin. */
const ZEROPS_HQ_LOCAL_KEY = "zerops-mate.zerops-hq-session.v1";

/** A client of the session package, which puts its bridge's frame into the page as it is made. */
function openHqBridge(apiBase: string, transport: typeof fetch): HqBridgeAttempt {
  const given = new AbortController();
  const client = createSessionClient({
    apiUrl: `${apiBase}/api/rest/public`,
    hqOrigin: zeropsHqOrigin(),
    appCode: zeropsLoginAppCode(),
    localKey: ZEROPS_HQ_LOCAL_KEY,
    fetch: readingRenewals((input, init) => transport(input, { signal: given.signal, ...init })),
  });
  const frame = [
    ...document.querySelectorAll<HTMLIFrameElement>('iframe[id^="zerops-session-bridge-"]'),
  ].at(-1);
  return {
    client,
    loaded: new Promise((resolve) =>
      frame?.addEventListener("load", () => resolve(), { once: true }),
    ),
    giveUp: () => {
      given.abort();
      frame?.remove();
    },
  };
}

export function makeZeropsHqClient(apiBase: string, transport: typeof fetch): ZeropsSessionClient {
  return makeHqBridgeAsks(
    () => openHqBridge(apiBase, transport),
    (delayMs, run) => void window.setTimeout(run, delayMs),
  );
}
