/**
 * The page's opening, begun by its boot entry (`boot.ts`) while the app's code loads: who the
 * person is and HQ's connection with its first question, beside the code. The app takes over what is
 * under way, each thing once:
 *
 * - **Zerops HQ's session** (`zeropsHqClient.ts`): the app goes on with the same client and frame.
 * - **The person** (`data/adapters/personAhead.ts`), asked with that session.
 * - **HQ's connection** (`data/adapters/hqStreamAhead.ts`): at once with the session this browser
 *   keeps, else through HQ's door with the person's Zerops session.
 *
 * The frame's first answer may be a session that has ended or is about to be renewed, which ends the
 * token at once. So one with less than `SESSION_LEFT_MS` is not used: the frame says the renewed
 * one next. When Zerops HQ names another person than the kept sign-in, or nobody, that sign-in's
 * connection closes untaken. The boot entry writes nothing: what it read reaches storage only
 * through the app.
 */
import { browserTransportFetch } from "@t3tools/client-runtime/data/browserFetch";
import {
  keptOwner,
  openHqStreamAhead,
  releaseHqStreamAhead,
  type HqAheadPage,
} from "@t3tools/client-runtime/data/hqStreamAhead";
import { askPersonAhead, withPersonAhead } from "@t3tools/client-runtime/data/personAhead";
import { DEFAULT_ZEROPS_API_BASE } from "@t3tools/client-runtime/zerops/apiBase";
import type { ZeropsSessionClient } from "@zerops/session/session.client";
import type { SessionView } from "@zerops/session/session.model";

import { organizationInPath } from "../appShell/bell.logic";
import { appPathOf } from "../basePath";
import { APP_VERSION } from "../branding";
import { isHostedStaticApp } from "../hostedPairing";
import { tabStorage } from "./tabSelection";
import { makeZeropsHqClient } from "./zeropsHqClient";

/** The least a session has left to be asked with: the package renews one 5 to 30 min before its end. */
const SESSION_LEFT_MS = 5 * 60_000;

/** The boot entry leaves the client in the page's memory: it and the app share no module. */
const page = globalThis as { __mateZeropsHqClient?: ZeropsSessionClient };

/** The platform this build talks to; prg1 when the build names none. */
export const zeropsApiBase = () =>
  import.meta.env.VITE_ZEROPS_API_URL?.trim() || DEFAULT_ZEROPS_API_BASE;

const lasts = (view: SessionView): boolean =>
  Date.parse(view.expiresAt) - Date.now() > SESSION_LEFT_MS;

/** Begins the page's opening; called once, by the boot entry. */
export function beginOpening(): void {
  const pathname = appPathOf(window.location.pathname);
  const opening: HqAheadPage = {
    hqOrigin: import.meta.env.VITE_HQ_ORIGIN ?? "",
    storage: tabStorage,
    pathname,
    addressed: organizationInPath(pathname),
    appVersion: APP_VERSION,
    hosted: isHostedStaticApp(),
    clientBuild: import.meta.env.APP_BUILD,
  };
  const owner = keptOwner(tabStorage);
  if (owner !== null) openHqStreamAhead(opening, owner, null);

  const apiBase = zeropsApiBase();
  const client = makeZeropsHqClient(apiBase, browserTransportFetch);
  page.__mateZeropsHqClient = client;
  const enter = (view: SessionView) => {
    askPersonAhead(apiBase, view.accessToken);
    openHqStreamAhead(opening, view.userId, view);
  };
  client.ready().then(
    (view) => {
      if (owner !== null && view?.userId !== owner) releaseHqStreamAhead(owner);
      if (view === null) return;
      if (lasts(view)) return enter(view);
      const stop = client.changes((next) => {
        stop();
        if (next !== null && lasts(next)) enter(next);
      });
    },
    // Zerops HQ gave no answer: the app asks it again and says so.
    () => undefined,
  );
}

/** Zerops HQ's client the boot entry made, for the app's session machine to go on with, else a new one. */
export function pageZeropsHqClient(): ZeropsSessionClient {
  return page.__mateZeropsHqClient ?? makeZeropsHqClient(zeropsApiBase(), browserTransportFetch);
}

/** How the app reaches Zerops: its first read of the person takes the boot entry's answer. */
export function pageZeropsFetch(): typeof browserTransportFetch {
  return withPersonAhead(zeropsApiBase(), browserTransportFetch);
}
