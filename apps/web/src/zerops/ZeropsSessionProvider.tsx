import { BROWSER_SIGNED_OUT } from "@t3tools/client-runtime/zerops/browserStanding";
import { writeBrowserStorage } from "../lib/storage";
/**
 * The signed-in Zerops account, available to every route.
 *
 * It sits outside the router because Zerops identity is independent of T3's
 * environment auth gate: `/zerops` and `/settings/zerops` are reachable
 * through more than one branch of that gate, and the session has to outlive
 * route transitions.
 *
 * The tab holds only Zerops HQ's access token, in memory — never on a mate server: HQ keeps the
 * session (`zeropsHq.ts`).
 */

import {
  ZeropsApiError,
  type ZeropsApiClient,
  clearZeropsSession,
  loadZeropsSelection,
  loadZeropsSession,
  resolveActiveZeropsOrganization,
  saveZeropsSelection,
  zeropsClientsFromUser,
  type ZeropsOrganization,
  type ZeropsSession,
  type ZeropsStorageAdapter,
  type ZeropsUser,
} from "@t3tools/client-runtime/zerops";
import {
  ZEROPS_REFRESH_LOCK,
  ZEROPS_SESSION_OWNER_STORAGE_KEY,
  makeZeropsSessionDriver,
  parseZeropsSessionOwner,
  type ZeropsSessionDriver,
  type ZeropsSessionOwner,
  type ZeropsSessionState,
} from "@t3tools/client-runtime/zerops/account";
import {
  makeZeropsSessionCalls,
  probeZeropsPrincipal,
  unavailableVerdict,
} from "@t3tools/client-runtime/data";
import { organizationInPath } from "../appShell/bell.logic";
import { addressOrganization } from "./addressOrganization";
import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { rememberBootFrame } from "./bootFrame";
import { browserPlatformSignals } from "./browserSignals";
// Its account hooks hold the account open and end its kept sessions: loaded before any account opens.
import { endKeptSessionsOf } from "./keptSessions";
import { drawnPerson, rememberPerson } from "./personMemory";
import { signInIntentAt } from "./signUpAddress";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { appBasePathHref, appPathOf } from "../basePath";
import { randomUUID } from "../lib/utils";
import {
  pageZeropsFetch,
  pageZeropsHqClient,
  zeropsApiBase,
  type AddressHolder,
} from "./openingAhead";
import { browserZeropsStorage } from "./storage";
import { makeZeropsHqPrompts, zeropsSessionOf, type ZeropsHqPrompts } from "./zeropsHq";

const browserSignOuts = new WeakMap<ZeropsApiClient, () => void>();
export function browserEnded(client: ZeropsApiClient) {
  browserSignOuts.get(client)?.();
}

export type ZeropsSessionStatus =
  | "loading"
  /** Zerops HQ gave no answer: who is signed in is not known, and it is asked again. */
  | "host-silent"
  | "unavailable"
  | "signed-out"
  | "totp-required"
  | "signed-in";
export type ZeropsOrganizationStatus = "idle" | "loading" | "needs-selection" | "selected";

export interface ZeropsSessionValue {
  readonly client: ZeropsApiClient;
  readonly status: ZeropsSessionStatus;
  readonly user: ZeropsUser | null;
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  /** Exact active clientUser scope, matching the Zerops GUI. */
  readonly activeOrganization: ZeropsOrganization | null;
  readonly organizationStatus: ZeropsOrganizationStatus;
  readonly updateVerifiedMemberships: (verified: ZeropsUser) => void;
  readonly selectOrganization: (membershipId: string) => Promise<void>;
  /** Zerops HQ's sign-in and sudo prompts. */
  readonly zeropsHq: ZeropsHqPrompts;
  readonly signOut: () => Promise<void>;
  readonly signInMessage?: string | undefined;
  readonly verifyAgain?: () => void;
  /**
   * A retry is running: a background one of a failed check, whose failure stays, saying it tries
   * again, or an ask of a Zerops HQ that did not answer.
   */
  readonly retrying?: boolean;
}

import { ZeropsSessionContext } from "./sessionContext";
export { useZeropsSession, useZeropsSessionOptional } from "./sessionContext";

/**
 * A person's own sign-out ends on the sign-in at the app's root: the address they were on belongs
 * to the account they left. The router follows the history it hears about through `popstate`.
 */
function leaveForSignIn(): void {
  const root = appBasePathHref();
  const { pathname, search, hash } = window.location;
  if (pathname === root && search === "" && hash === "") return;
  window.history.replaceState(null, "", root);
  window.dispatchEvent(new Event("popstate"));
}

/** What a page reads of the session machine's state. */
function statusOf(state: ZeropsSessionState): ZeropsSessionStatus {
  // A kept person is drawn while Zerops' read of them is out or unanswered.
  if (drawnPerson(state) !== null) return "signed-in";
  switch (state.status) {
    case "booting":
      return "loading";
    case "verifying":
      // A background retry of a failed check keeps the failure shown; only a fresh check, or the
      // person's own Verify again, says it is checking.
      return state.retry === true ? "unavailable" : "loading";
    case "second-factor":
      return "totp-required";
    default:
      return state.status;
  }
}

/**
 * The owner record in the origin's shared `localStorage`, beside the session
 * key. Where storage is blocked, even reaching `localStorage` throws, and the
 * tab adopts by principal alone.
 */
function ownerRecordIn(browser: Window) {
  return {
    read: (): ZeropsSessionOwner | null => {
      try {
        return parseZeropsSessionOwner(
          browser.localStorage.getItem(ZEROPS_SESSION_OWNER_STORAGE_KEY),
        );
      } catch {
        return null;
      }
    },
    write: (owner: ZeropsSessionOwner) => {
      try {
        writeBrowserStorage(
          browser.localStorage,
          ZEROPS_SESSION_OWNER_STORAGE_KEY,
          JSON.stringify(owner),
        );
      } catch {
        /* A storage policy can make this login memory-only. */
      }
    },
  };
}

/**
 * The tab's Zerops client and the session machine over it. The window, its
 * lock manager and its timers are this tab's, taken once: the client and the
 * machine keep them for the page's lifetime.
 */
function makeSession(storage: ZeropsStorageAdapter) {
  // The recipe endpoint mock passes all other traffic to the platform.
  const apiBase = zeropsApiBase();
  const fetch = pageZeropsFetch();
  const browser = window;
  const hq = pageZeropsHqClient();
  // Web Locks exist only in a secure context; without them each tab renews alone.
  const locks: LockManager | undefined = browser.navigator.locks;
  let driver!: ZeropsSessionDriver;
  /** True while the person's own sign-out runs: its session end is no refusal. */
  let signingOut = false;
  let signInMessage: string | undefined;
  const owner = ownerRecordIn(browser);
  const calls = makeZeropsSessionCalls({
    baseUrl: apiBase,
    // The client's own token writes hold the same locks as every other writer in this browser.
    fetch,
    onSessionChange: (session: ZeropsSession | null) => {
      if (session === null) {
        // The client clears itself when a refresh fails mid-flight, so a
        // session that dies between renders cannot leave an
        // authorized-looking UI behind.
        driver.send({ type: "SESSION_ENDED", cause: signingOut ? "signed-out" : "refused" });
      }
    },
    sessionOwner: {
      renew: async (stale: ZeropsSession) => {
        const renewed = await hq.rejected(stale.accessToken);
        if (renewed === null) return null;
        // Another person's session is no renewal: the machine's probe switches the account.
        if (renewed.userId !== stale.userId)
          throw new ZeropsApiError(
            "Your Zerops session changed to another account.",
            "expired-session",
            401,
          );
        return zeropsSessionOf(renewed);
      },
    },
  });
  const { client } = calls;
  const prompts = makeZeropsHqPrompts(hq, {
    scheme: () => (browser.document.documentElement?.classList.contains("dark") ? "dark" : "light"),
  });
  /**
   * HQ's sign-in opens by itself where it shows in the landing, as its sign-up at the sign-up
   * address: a device login's popup needs a click.
   */
  const promptSignIn = () => {
    if (hq.mode() !== "device-login") prompts.signIn(signInIntentAt(browser.location.pathname));
  };
  driver = makeZeropsSessionDriver({
    loadStored: () => hq.ready().then((view) => (view === null ? null : zeropsSessionOf(view))),
    verify: async (session) => {
      client.restoreSession(session);
      try {
        return { kind: "user", user: await calls.readUser() };
      } catch (cause) {
        // The client has already cleared a session the API refused; that login's kept sessions end
        // through the machine's `end-stale-owner`.
        if (client.session !== null) return unavailableVerdict(cause);
        return { kind: "unauthorized" };
      }
    },
    probe: (session) => probeZeropsPrincipal({ fetch, baseUrl: client.baseUrl }, session),
    adopt: (session) => client.adoptRenewedSession(session),
    forgetSession: () => client.forgetSession(),
    openAccount: (userId) => {
      signInMessage = undefined;
      browserSignOuts.set(client, () => {
        browserSignOuts.delete(client);
        signInMessage = BROWSER_SIGNED_OUT;
        void signOut();
      });
      openAccountLifetime(userId);
    },
    closeAccount: closeAccountLifetime,
    endKeptSessionsOf: (userId) => void endKeptSessionsOf(userId),
    owner,
    withRefreshLock: (work) =>
      locks === undefined ? Promise.resolve().then(work) : locks.request(ZEROPS_REFRESH_LOCK, work),
    nowMs: () => performance.now(),
    setTimer: (delayMs, fire) => {
      const timer = browser.setTimeout(fire, delayMs);
      return () => browser.clearTimeout(timer);
    },
    random: Math.random,
    // Not `navigator.onLine`: it can say offline while requests flow, and a renewal skipped for it
    // lets the token lapse; through a real outage the renewal only fails and is asked again.
    awake: () => !browserPlatformSignals.hidden(),
    newGeneration: randomUUID,
    reauth: promptSignIn,
  });
  /**
   * Forgets the session here at once — the owner record, every tab — then ends it in HQ and at the
   * platform in the background.
   */
  const signOut = async () => {
    signingOut = true;
    try {
      await client.signOutLocally();
    } finally {
      signingOut = false;
    }
    // HQ's sign-out ends the session in every Zerops app, and at the platform. An HQ that doesn't
    // answer can't hold the person here.
    void hq.signOut().catch(() => undefined);
    leaveForSignIn();
  };
  /**
   * Every change HQ's session goes through, in any app or tab, reaches the machine as a stored
   * session would. A session that ends under an open account, unless by this tab's sign-out,
   * opens HQ's sign-in in the landing.
   */
  const watchHq = () =>
    hq.changes((view) => {
      const next = view === null ? null : zeropsSessionOf(view);
      const ended = next === null && statusOf(driver.state()) === "signed-in" && !signingOut;
      driver.send({
        type: "STORAGE_CHANGED",
        next,
        held: next !== null && next.accessToken === client.session?.accessToken,
      });
      if (ended) promptSignIn();
      // A session that arrives by any route answers a sign-in still out, or one that gave up.
      if (next !== null && prompts.state().kind === "sign-in") prompts.close();
    });
  /**
   * The first answer of a load that finds nobody signed in opens HQ's sign-in. The session a
   * build before HQ's kept here is signed out at the platform and forgotten.
   */
  const startHq = () => {
    void loadZeropsSession(storage).then((old) => {
      if (old === null) return;
      void clearZeropsSession(storage);
      void calls.revoke(old);
    });
    const stop = driver.subscribe(() => {
      const { status } = driver.state();
      if (status === "booting" || status === "host-silent" || status === "verifying") return;
      stop();
      if (status === "signed-out") promptSignIn();
    });
    return stop;
  };
  return {
    client,
    driver,
    prompts,
    signOut,
    signInMessage: () => signInMessage,
    startHq,
    watchHq,
  };
}

export function ZeropsSessionProvider({
  children,
  storage = browserZeropsStorage,
}: {
  readonly children: ReactNode;
  readonly storage?: ZeropsStorageAdapter;
}) {
  // The organization chosen for one Zerops user, named with them: another person's choice never
  // shows, and deciding again for the same person keeps theirs in place until it differs.
  const [choice, setChoice] = useState<{
    readonly userId: string;
    readonly membershipId: string | null;
    readonly status: Exclude<ZeropsOrganizationStatus, "idle">;
  } | null>(null);

  const {
    client,
    driver,
    prompts,
    signOut,
    signInMessage: readSignInMessage,
    startHq,
    watchHq,
  } = useMemo(() => makeSession(storage), [storage]);
  const machine = useSyncExternalStore(driver.subscribe, driver.state);
  // Read as a store: a bare call would be remembered with its unchanging function.
  const signInMessage = useSyncExternalStore(driver.subscribe, readSignInMessage);
  const status = statusOf(machine);
  const retrying =
    (machine.status === "verifying" && machine.retry === true) ||
    (machine.status === "host-silent" && machine.retryAt === null);
  const user = drawnPerson(machine);

  useEffect(() => {
    const stopHq = startHq();
    const stop = driver.start();
    return () => {
      stopHq();
      stop();
    };
  }, [driver, startHq]);
  useEffect(watchHq, [watchHq]);
  // The next load's first frame (`bootFrame.ts`): the app's once the session is signed in, the
  // sign-in's once it is signed out. Written as the state changes, ahead of any reload it causes.
  // The status also stands on <html data-zerops-session>, the one fact a tool that looks at the
  // page (mate-dev's Look) reads to tell signed in from signed out on every route.
  useEffect(() => {
    const remember = () => {
      const state = driver.state();
      const status = statusOf(state);
      rememberBootFrame(status);
      // The person as Zerops answered them, for their next load (`personMemory.ts`).
      if (state.status === "signed-in") rememberPerson(state.user);
      document.documentElement.dataset.zeropsSession = status;
    };
    remember();
    return driver.subscribe(remember);
  }, [driver]);

  // Identity is shared across tabs; organization and navigation are not. HQ's session reaches
  // this tab through `changes`; storage carries only the owner record, so a sign-in or sign-out
  // in another tab reaches this one in any state, without a reload.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== ZEROPS_SESSION_OWNER_STORAGE_KEY) return;
      driver.send({ type: "OWNER_CHANGED", owner: parseZeropsSessionOwner(event.newValue) });
    };
    window.addEventListener("storage", onStorage);
    const stopWakes = browserPlatformSignals.listen((signal) => {
      if (signal.type === "wake" && signal.visible) {
        driver.send({ type: "WAKE", trigger: signal.cause === "online" ? "online" : "visible" });
      } else if (signal.type === "visibility" && !signal.hidden) {
        // A retry deadline can pass while hidden even on a short tab switch.
        driver.send({ type: "WAKE", trigger: "tick" });
      }
    });
    return () => {
      window.removeEventListener("storage", onStorage);
      stopWakes();
    };
  }, [driver]);

  const userId = user?.id ?? null;
  // One list while the memberships read the same: a record that changes only the person's name
  // chooses no organization again.
  const organizationsJson = useMemo(
    () => JSON.stringify(user ? zeropsClientsFromUser(user) : []),
    [user],
  );
  const organizations = useMemo(
    () => JSON.parse(organizationsJson) as ReadonlyArray<ZeropsOrganization>,
    [organizationsJson],
  );
  const ownChoice = userId !== null && choice?.userId === userId ? choice : null;
  const selectedMembershipId = ownChoice?.membershipId ?? null;
  const activeOrganization = useMemo(
    () =>
      organizations.find((organization) => organization.membershipId === selectedMembershipId) ??
      null,
    [organizations, selectedMembershipId],
  );
  // Selected names an organization on show: one whose membership left waits for the next choice.
  const organizationStatus: ZeropsOrganizationStatus =
    userId === null
      ? "idle"
      : ownChoice === null || (ownChoice.status === "selected" && activeOrganization === null)
        ? "loading"
        : ownChoice.status;
  // The memberships are Zerops' answer of this load, not the person as this browser kept them.
  const answered = machine.status === "signed-in";

  /**
   * What the page's address names, asked of HQ once for the person: its `holder` until the person
   * chooses an organization themselves, and the organization it answered.
   */
  const address = useRef<{
    readonly userId: string;
    readonly holder: AddressHolder | null;
    found: string | null;
    settled: boolean;
  } | null>(null);

  // The platform GUI persists the exact clientUser membership. Restore it per
  // Zerops user, unless the address names an organization (`/org/<id>`): that one, also one made a
  // moment before, which only Zerops' answer holds. An address that names what one of their
  // organizations holds (a conversation, a Mate, a change, a project) opens that one. Multiple new
  // memberships deliberately require a choice. A remembered membership that left (the person removed) moves to their next
  // organization.
  useEffect(() => {
    if (userId === null) {
      setChoice(null);
      return;
    }
    let cancelled = false;
    void loadZeropsSelection(storage, userId).then(async (selection) => {
      if (cancelled) return;
      const choose = async (preferredClientId: string | null) => {
        const decision = resolveActiveZeropsOrganization(organizations, {
          preferredClientId,
          storedClientUserId: selection.clientUserId,
          answered,
        });
        if (decision.kind !== "selected") {
          setChoice({
            userId,
            membershipId: null,
            status: decision.kind === "wait" ? "loading" : "needs-selection",
          });
          return;
        }
        const selected = decision.organization;
        setChoice({ userId, membershipId: selected.membershipId, status: "selected" });
        await saveZeropsSelection(storage, {
          userId,
          clientUserId: selected.membershipId,
          clientId: selected.id,
        });
      };
      if (address.current?.userId !== userId && organizations.length > 1) {
        const holder = addressOrganization(userId, client);
        address.current = { userId, holder, found: null, settled: holder === null };
      }
      const asked = address.current;
      if (asked === null || asked.holder === null || asked.settled)
        return choose(
          organizationInPath(appPathOf(window.location.pathname)) ?? asked?.found ?? null,
        );
      if (!asked.holder.waits()) await choose(null);
      await asked.holder.begun;
      if (cancelled || address.current !== asked) return;
      setChoice({ userId, membershipId: null, status: "loading" });
      asked.found = await asked.holder.found;
      asked.settled = true;
      if (!cancelled && address.current === asked) await choose(asked.found);
    });
    return () => {
      cancelled = true;
    };
  }, [answered, client, organizations, storage, userId]);

  const selectOrganization = useCallback(
    async (membershipId: string) => {
      if (userId === null) return;
      const selected = organizations.find(
        (organization) => organization.membershipId === membershipId,
      );
      if (!selected) return;
      address.current = { userId, holder: null, found: null, settled: true };
      setChoice({ userId, membershipId: selected.membershipId, status: "selected" });
      await saveZeropsSelection(storage, {
        userId,
        clientUserId: selected.membershipId,
        clientId: selected.id,
      });
    },
    [organizations, storage, userId],
  );

  const updateVerifiedMemberships = useCallback(
    (verified: ZeropsUser) => {
      const current = driver.state();
      if (current.status !== "signed-in" || current.user.id !== verified.id) return;
      if (
        JSON.stringify(zeropsClientsFromUser(current.user)) ===
        JSON.stringify(zeropsClientsFromUser(verified))
      )
        return;
      driver.send({ type: "USER_UPDATED", user: verified });
    },
    [driver],
  );

  const value = useMemo<ZeropsSessionValue>(
    () => ({
      client,
      status,
      user,
      organizations,
      activeOrganization,
      organizationStatus,
      selectOrganization,
      updateVerifiedMemberships,
      verifyAgain: () => driver.send({ type: "VERIFY_AGAIN" }),
      retrying,
      zeropsHq: prompts,
      signOut,
      signInMessage,
    }),
    [
      activeOrganization,
      client,
      driver,
      organizationStatus,
      organizations,
      prompts,
      selectOrganization,
      signOut,
      signInMessage,
      updateVerifiedMemberships,
      status,
      retrying,
      user,
    ],
  );

  return <ZeropsSessionContext value={value}>{children}</ZeropsSessionContext>;
}
