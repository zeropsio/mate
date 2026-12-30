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
 * connection closes untaken. The boot entry stores only the browser's own key. The app keeps the sessions.
 */
import { browserName } from "@t3tools/client-runtime/connection/clientPresentation";
import { prepare } from "@t3tools/client-runtime/zerops/browserKey";
import { browserTransportFetch } from "@t3tools/client-runtime/data/browserFetch";
import {
  addressAhead,
  keptOwner,
  openHqStreamAhead,
  releaseHqStreamAhead,
  type HolderSaid,
  type HqAheadPage,
} from "@t3tools/client-runtime/data/hqStreamAhead";
import { askPersonAhead, withPersonAhead } from "@t3tools/client-runtime/data/personAhead";
import { DEFAULT_ZEROPS_API_BASE } from "@t3tools/client-runtime/zerops/apiBase";
import { addressNames } from "@t3tools/client-runtime/zerops/addressNames";
import type { ZeropsSessionClient } from "@zerops/session/session.client";
import type { SessionView } from "@zerops/session/session.model";

import { organizationInPath } from "../appShell/bell.logic";
import { appPathOf } from "../basePath";
import { APP_VERSION } from "../branding";
import { isElectron } from "../env";
import { isHostedStaticApp } from "../hostedPairing";
import { inShell } from "../shell";
import { MAY_LEAVE, noRenewalUnderWay } from "./sessionRenewal";
import { tabStorage } from "./tabSelection";
import { makeZeropsHqClient } from "./zeropsHqClient";

/** The least a session has left to be asked with: the package renews one 5 to 30 min before its end. */
const SESSION_LEFT_MS = 5 * 60_000;

/** The boot entry leaves the client in the page's memory: it and the app share no module. */
const page = globalThis as {
  __mateZeropsHqClient?: ZeropsSessionClient;
  [MAY_LEAVE]?: Promise<void>;
};

/** The platform this build talks to; prg1 when the build names none. */
export const zeropsApiBase = () =>
  import.meta.env.VITE_ZEROPS_API_URL?.trim() || DEFAULT_ZEROPS_API_BASE;

const lasts = (view: SessionView): boolean =>
  Date.parse(view.expiresAt) - Date.now() > SESSION_LEFT_MS;

export const doorBrowserName = () =>
  browserName(navigator, isElectron ? "desktop" : inShell() ? "phone" : "web");

/** The page as its address opens it. */
function pageOpening(): HqAheadPage {
  const pathname = appPathOf(window.location.pathname);
  return {
    browserName: doorBrowserName(),
    hqOrigin: import.meta.env.VITE_HQ_ORIGIN ?? "",
    storage: tabStorage,
    pathname,
    addressed: organizationInPath(pathname),
    names: addressNames(pathname),
    appVersion: APP_VERSION,
    hosted: isHostedStaticApp(),
    clientBuild: import.meta.env.APP_BUILD,
  };
}

/** Begins the page's opening; called once, by the boot entry. */
export function beginOpening(): void {
  prepare();
  const opening = pageOpening();
  const owner = keptOwner(tabStorage);
  if (owner !== null) openHqStreamAhead(opening, owner, null);

  const apiBase = zeropsApiBase();
  const client = makeZeropsHqClient(apiBase, browserTransportFetch);
  page.__mateZeropsHqClient = client;
  page[MAY_LEAVE] = noRenewalUnderWay(client, Date.now());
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

/** How long the page waits to hear which organization holds the address, before it goes on without. */
const HOLDER_MS = 5_000;

/** Which organization holds what the page's address names, as HQ is asked it once. */
export interface AddressHolder {
  /** Whether the page waits for it: false while the organization the browser kept may hold it. */
  readonly waits: () => boolean;
  /** Settles when the page has to wait; never when the kept organization holds it. */
  readonly begun: Promise<void>;
  /** The organization, once `begun`: `null` when HQ found none, refused or did not say in time. */
  readonly found: Promise<string | null>;
}

/**
 * Asks which of the organizations of `userId` holds what the page's address names; `null` for an
 * address that names nothing or its organization itself. It goes on with what the boot entry asked,
 * and asks HQ's door where that asked nothing (a sign-in on this page) or HQ said the organization
 * the browser kept does not hold it. The connection that door opens is the one the app then takes.
 */
export function addressHolder(
  userId: string,
  access: () => Promise<{ readonly token: string; readonly expiresAt: string }>,
): AddressHolder | null {
  const opening = pageOpening();
  if (isElectron || opening.addressed !== null || opening.names === null) return null;
  const intime = (orgId: Promise<string | null>) =>
    Promise.race([
      // No access or no answer names nobody: the client's own sign-in says what failed.
      orgId.then(
        (holder) => holder,
        () => null,
      ),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), HOLDER_MS)),
    ]);
  const byDoor = async (elsewhere: boolean): Promise<HolderSaid> => {
    const { token, expiresAt } = await access();
    // What was asked before gave no organization: nothing of it is taken.
    releaseHqStreamAhead(userId);
    openHqStreamAhead({ ...opening, elsewhere }, userId, { accessToken: token, expiresAt });
    const asked = addressAhead(userId);
    return asked?.kind === "door" ? asked.said : "unsaid";
  };
  /** A door that did not say is asked once more, with the sign-in as it stands now. */
  const holderOf = async (elsewhere: boolean, first: Promise<HolderSaid>) => {
    let said = await first;
    if (said === "unsaid") said = await byDoor(elsewhere);
    return said === "unsaid" ? null : said.orgId;
  };
  openHqStreamAhead(opening, userId, null);
  const asked = addressAhead(userId);
  if (asked?.kind === "kept")
    return {
      waits: asked.elsewhere,
      begun: asked.foundElsewhere,
      found: asked.foundElsewhere.then(() => intime(holderOf(true, byDoor(true)))),
    };
  return {
    waits: () => true,
    begun: Promise.resolve(),
    found: intime(holderOf(false, asked === null ? byDoor(false) : asked.said)),
  };
}
