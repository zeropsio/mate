import { expect, it } from "vite-plus/test";

import type { ZeropsUser } from "./api/account.ts";
import {
  makeZeropsSessionDriver,
  zeropsSessionDrawn,
  type ZeropsHostSession,
} from "./account/session.ts";
import type { ZeropsPrincipalVerdict } from "./data/zeropsSession.ts";

type Ports = Parameters<typeof makeZeropsSessionDriver>[0];

const person = (id: string): ZeropsUser => ({ id, email: `${id}@example.test` }) as ZeropsUser;
const sessionOf = (userId: string, accessToken = "t"): ZeropsHostSession => ({
  accessToken,
  expiresAt: "2026-12-11T12:00:00.000Z",
  userId,
});
/** A read of the person that Zerops has not answered. */
const out = new Promise<ZeropsPrincipalVerdict>(() => undefined);

/** A tab whose session host answers `hosted`, and what the tab did to the account, in order. */
function tab(hosted: ZeropsHostSession | null, ports: Partial<Ports> = {}) {
  const account: string[] = [];
  const ended: string[] = [];
  const driver = makeZeropsSessionDriver({
    loadStored: async () => hosted,
    verify: () => out,
    probe: async () => ({ kind: "unauthorized" }),
    adopt: () => undefined,
    forgetSession: () => undefined,
    openAccount: (userId) => account.push(`open ${userId}`),
    closeAccount: () => account.push("close"),
    endKeptSessionsOf: (userId) => ended.push(userId),
    owner: { read: () => ({ userId: "a", loginGeneration: "g" }), write: () => undefined },
    withRefreshLock: (work) => work(),
    nowMs: () => 0,
    setTimer: () => () => undefined,
    random: () => 0,
    awake: () => true,
    newGeneration: () => "g2",
    reauth: () => undefined,
    ...ports,
  });
  /** Resolves once the tab's state is `status`, or, for `"answered"`, once Zerops answered its read. */
  const reached = (status: string) =>
    new Promise<void>((resolve) => {
      const there = () =>
        status === "answered"
          ? !["booting", "verifying"].includes(driver.state().status)
          : driver.state().status === status;
      if (there()) return resolve();
      const stop = driver.subscribe(() => {
        if (!there()) return;
        stop();
        resolve();
      });
    });
  driver.start();
  return { driver, account, ended, reached };
}

// witness: packages/client-runtime/src/zerops/account/session.ts | if (owner !== null && owner.userId !== effect.principal) → if (owner !== null && owner.userId === effect.principal)
it("ZV-STALE-OWNER: A load whose first answer names nobody, or a person other than the one the owner record names, ends that recorded login's kept HQ sessions; a load that names the recorded person keeps them; breaks: a Zerops sign-out or account switch made while no Mate tab was open leaves the previous person's HQ session live in this browser for up to six hours", async () => {
  const nobody = tab(null);
  await nobody.reached("signed-out");
  expect(nobody.ended).toEqual(["a"]);
  const other = tab(sessionOf("b"));
  await other.reached("verifying");
  expect(other.ended).toEqual(["a"]);
  const recorded = tab(sessionOf("a"));
  await recorded.reached("verifying");
  expect(recorded.ended).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | const same = accountOf(from) === session.userId; → const same = accountOf(from) !== session.userId;
it("ZV-HOST-OPENS: The account of the person the session host names opens on the host's answer, while the tab's own read of that person from Zerops is still out; breaks: every load waits for one more Zerops read before the account opens", async () => {
  const { account, reached } = tab(sessionOf("a"));
  await reached("verifying");
  expect(account).toEqual(["open a"]);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | return kept !== null && kept.id === accountOf(state) ? kept : null; → return kept !== null && kept.id !== accountOf(state) ? kept : null;
it("ZV-KEPT-PERSON: While the tab's read of the person is out or unanswered, the tab draws the person this browser keeps for the account the session host opened, never one kept for another person, and Zerops' answer replaces the kept record; breaks: a returning person waits on a blank page for one more Zerops read, or sees another person's name over their account", async () => {
  let answer: (verdict: ZeropsPrincipalVerdict) => void = () => undefined;
  const kept = { ...person("a"), fullName: "Kept" };
  const read = { ...person("a"), fullName: "Read" };
  const { driver, reached } = tab(sessionOf("a"), {
    verify: () => new Promise((resolve) => (answer = resolve)),
  });
  expect(zeropsSessionDrawn(driver.state(), kept)).toBeNull();
  await reached("verifying");
  expect(zeropsSessionDrawn(driver.state(), kept)).toEqual(kept);
  expect(zeropsSessionDrawn(driver.state(), person("b"))).toBeNull();
  answer({ kind: "user", user: read });
  await reached("signed-in");
  expect(zeropsSessionDrawn(driver.state(), kept)).toEqual(read);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | if (verdict.kind !== "unavailable") → if (verdict.kind === "unavailable")
it("ZV-UNANSWERED-KEEPS: A read of the person that Zerops does not answer closes nothing: the account stays open, the kept person stays drawn and the read is asked again; breaks: a Zerops outage puts out a person who was already let in", async () => {
  const kept = person("a");
  const { driver, account, reached } = tab(sessionOf("a"), {
    verify: async () => ({ kind: "unavailable" }),
  });
  await reached("answered");
  expect(driver.state().status).toBe("unavailable");
  expect(account).toEqual(["open a"]);
  expect(zeropsSessionDrawn(driver.state(), kept)).toEqual(kept);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | ...(options.closeAccount && accountOf(state) !== null → ...(options.closeAccount && state.status === "signed-in"
it("ZV-HOST-OTHER: When the session host names another person while the first person's read is out, the first account closes before the other's opens; breaks: one person's kept data stays open under another person's session", async () => {
  const { driver, account, reached } = tab(sessionOf("a"));
  await reached("verifying");
  driver.send({ type: "STORAGE_CHANGED", next: sessionOf("b", "t2"), held: false });
  expect(account).toEqual(["open a", "close", "open b"]);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | ...leaving(from, { closeAccount: !same }), → ...leaving(from, { closeAccount: true }),
it("ZV-RENEWED-STAYS: A renewed token the session host hands over for the same person neither closes nor reopens their account; breaks: every token renewal during a slow read drops what the person has open", async () => {
  const { driver, account, reached } = tab(sessionOf("a"));
  await reached("verifying");
  driver.send({ type: "STORAGE_CHANGED", next: sessionOf("a", "t2"), held: false });
  expect(account).toEqual(["open a"]);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | if (verdict.kind === "user" && verdict.user.id === state.session.userId) → if (verdict.kind === "user")
it("ZV-READ-OTHER: A read that Zerops answers for another person than the session host named signs the tab out and closes the account it opened; breaks: the page draws one person's record over another person's account", async () => {
  const { driver, account, reached } = tab(sessionOf("a"), {
    verify: async () => ({ kind: "user", user: person("b") }),
  });
  await reached("answered");
  expect(driver.state().status).toBe("signed-out");
  expect(account).toEqual(["open a", "close"]);
});

/** A session host that gives no answer until `answers` does, and the retry timer the tab armed last. */
function silentHost() {
  let answers: ZeropsHostSession | null | undefined;
  let asks = 0;
  let due: (() => void) | null = null;
  let at = 0;
  let now = 0;
  const opened = tab(null, {
    loadStored: async () => {
      asks += 1;
      if (answers === undefined) throw new Error("no answer");
      return answers;
    },
    nowMs: () => now,
    random: () => 0.5,
    setTimer: (delayMs, fire) => {
      at = delayMs;
      due = fire;
      return () => (due = null);
    },
  });
  /** The ask that is out has failed and the next one is armed. */
  const waits = async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
    expect(opened.driver.state()).toMatchObject({
      status: "host-silent",
      retryAt: expect.any(Number),
    });
  };
  return {
    ...opened,
    waits,
    asks: () => asks,
    wait: () => at,
    answer: (session: ZeropsHostSession | null) => (answers = session),
    /** The armed retry comes due. */
    pass: () => {
      now += at;
      due?.();
    },
  };
}

// witness: packages/client-runtime/src/zerops/account/session.ts | () => answer(asked, { type: "HOST_SILENT" }), → () => answer(asked, { type: "LOADED", session: null }),
it("ZV-HOST-SILENT: A session host that gives no answer signs nobody out: the tab waits, ends no kept session, asks again after 2, 4 and 8 seconds, and opens the person's account on the host's answer; breaks: one lost request on a load puts a signed-in person on the sign-in, ends their HQ session and leaves them there until they reload", async () => {
  const host = silentHost();
  const waited: number[] = [];
  for (let round = 0; round < 3; round += 1) {
    await host.waits();
    waited.push(host.wait());
    if (round === 2) host.answer(sessionOf("a"));
    host.pass();
  }
  expect(waited).toEqual([2_000, 4_000, 8_000]);
  await host.reached("verifying");
  expect(host.asks()).toBe(4);
  expect(host.ended).toEqual([]);
  expect(host.account).toEqual(["open a"]);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | if (state.status === "host-silent") { → if (state.status === "booting") {
it("ZV-HOST-SILENT-NOW: The person's Try now, and a computer back online, ask a silent session host at once and start its waits over; breaks: a person whose network is back waits out up to a minute", async () => {
  const host = silentHost();
  await host.waits();
  host.pass();
  await host.waits();
  expect(host.wait()).toBe(4_000);
  host.driver.send({ type: "VERIFY_AGAIN" });
  expect(host.asks()).toBe(3);
  await host.waits();
  expect(host.wait()).toBe(2_000);
  host.driver.send({ type: "WAKE", trigger: "online" });
  expect(host.asks()).toBe(4);
});

// witness: packages/client-runtime/src/zerops/account/session.ts | return nobody(state); → return stay(state);
it("ZV-HOST-LATE: An answer that comes between two asks counts: nobody signed in reads as signed out, and the armed ask is dropped; breaks: a signed-out person waits for the next ask though Zerops HQ already answered", async () => {
  const host = silentHost();
  await host.waits();
  host.driver.send({ type: "STORAGE_CHANGED", next: null, held: false });
  expect(host.driver.state().status).toBe("signed-out");
  host.pass();
  expect(host.asks()).toBe(1);
});
