import { ZeropsApiClient, type ZeropsSession } from "@t3tools/client-runtime/zerops";
import { sharedHq } from "@t3tools/client-runtime/zerops/hq";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { accountHqApi, keptHqKey } from "./accountHq";
import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { closedBrowserCode, keptHqSessions, keptBrowserStanding } from "./keptSessions";

const hq = sharedHq("https://hq.example");
const orgId = "org-studio";
const person = "user-one";
const session = (accessToken: string): ZeropsSession => ({
  accessToken,
  expiresAt: "2099-01-01T00:00:00.000Z",
  userId: person,
});

const values = new Map<string, string>();
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalFetch = globalThis.fetch;

beforeEach(() => {
  values.clear();
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage, CustomEvent }),
  });
  // HQ answers every Mate's ticket with the Mate's origin.
  globalThis.fetch = async () =>
    Response.json({ origin: "https://mate.example", expiresAt: "2099-01-01T00:00:00.000Z" });
});

afterEach(async () => {
  await closeAccountLifetime();
  globalThis.fetch = originalFetch;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

/** The account open, with an HQ session it kept for the organization, as a reload finds it. */
function openAccount() {
  openAccountLifetime(person);
  keptHqSessions.keep(keptHqKey(orgId, hq), {
    address: hq.address,
    token: "hq-session",
    expiresAtEpochMs: Date.parse("2099-01-01T00:00:00.000Z"),
  });
}

/** The Mate origin HQ's ticket names, or what refused the call. */
const ticketOrigin = (api: ReturnType<typeof accountHqApi>) =>
  api === null
    ? null
    : api.mateTicket("project-shop").then(
        (ticket) => ticket.origin,
        (cause: unknown) => cause,
      );

// witness: apps/web/src/zerops/accountHq.ts | const isCurrent = captureAccountLifetime(); → const isCurrent = ((held) => () => client.session === held)(client.session);
it("CDS-HQ-SAME-PERSON: The HQ client a screen took stays the account's one and keeps answering after the session machine reads the same person's Zerops session again; breaks: a cold conversation link leaves the menu and the Mate on a refusal that Try again never clears", async () => {
  const client = new ZeropsApiClient();
  openAccount();
  client.restoreSession(session("zerops-first"));
  const held = accountHqApi(client, orgId, hq);

  // The session host names the same person again, with a renewed token: the account stays open.
  client.restoreSession(session("zerops-renewed"));

  expect(accountHqApi(client, orgId, hq)).toBe(held);
  expect(await ticketOrigin(held)).toBe("https://mate.example");
});

// witness: apps/web/src/zerops/accountHq.ts | if (accountId === null) return null; → if (accountId === "") return null;
it("CDS-HQ-CLOSED: No HQ client is made while no account is open, and once the account opens its own answers; breaks: a screen drawn before the account opens holds a client that refuses every call", async () => {
  const client = new ZeropsApiClient();
  client.restoreSession(session("zerops-first"));

  expect(accountHqApi(client, orgId, hq)).toBeNull();

  openAccount();
  expect(await ticketOrigin(accountHqApi(client, orgId, hq))).toBe("https://mate.example");
});

// witness: apps/web/src/zerops/keptSessions.ts | window.localStorage.removeItem(browserKey) → window.localStorage.removeItem(hqKey)
it("CDS-BROWSER-CLOSE: Signing out forgets the browser standing and keeps the browser key", async () => {
  const { publicKey } = await import("@t3tools/client-runtime/zerops/browserKey");
  const key = await publicKey();
  const client = new ZeropsApiClient();
  client.restoreSession(session("access"));
  openAccountLifetime(person);
  globalThis.fetch = async (url) =>
    String(url).endsWith("/api/door")
      ? Response.json({
          session: "fresh",
          expiresAt: "2099-01-01T00:00:00Z",
          browser: { id: "here", known: true },
        })
      : Response.json({ apps: [], ungrouped: [] });
  const api = accountHqApi(client, orgId, hq)!;
  await api.structure();
  expect(api.thisBrowser()?.known).toBe(true);
  expect(keptHqSessions.read(keptHqKey(orgId, hq))?.browserId).toBe("here");
  closedBrowserCode.write("here");
  expect(closedBrowserCode.read()).toBe("here");
  await closeAccountLifetime();
  openAccountLifetime(person);
  expect(accountHqApi(client, orgId, hq)?.thisBrowser()).toBeNull();
  expect(keptBrowserStanding(hq.address).read() === null).toBe(true);
  expect(closedBrowserCode.read()).toBeNull();
  expect(key !== null && key === (await publicKey())).toBe(true);
});
