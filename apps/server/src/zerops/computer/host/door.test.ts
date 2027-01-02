// @effect-diagnostics nodeBuiltinImport:off globalDate:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import { makeStop, type Stop } from "./stop.ts";
import { clockBounds } from "./ownAddresses.ts";
import * as NodeCrypto from "node:crypto";
import { expect, it, vi } from "vite-plus/test";
import { computerDoorYesText } from "@t3tools/shared/computerDoor";
import { makeDoor, type DoorOptions } from "./door.ts";

const hq = NodeCrypto.generateKeyPairSync("ed25519");
const publicKey = hq.publicKey.export({ format: "jwk" }).x!;
const owner = { userId: "person", since: null };
const address = "10.0.0.1";
const at = 10_000;
const visit = {
  id: "visit",
  address,
  began: new Date(at).toISOString(),
  seen: new Date(at + 1000).toISOString(),
};
const entry = { kind: "mate_entered", way: "ssh", number: 2, at: visit.began, visits: [visit] };
const closing = { kind: "deployed", number: 300, at };
const change = {
  kind: "mate_deployed",
  number: 2,
  at: visit.began,
  by: { kind: "person", userId: "colleague" },
};
const browser = () => {
  const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const key = Buffer.concat([
    Buffer.of(4),
    Buffer.from(x!, "base64url"),
    Buffer.from(y!, "base64url"),
  ]).toString("base64url");
  const sign = (text: string) =>
    NodeCrypto.sign("sha256", Buffer.from(text), {
      key: privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
  return { known: { key, number: "12", standing: "known" }, sign };
};
const a = browser(),
  b = browser(),
  c = browser();
const confirmed = (by: typeof a, next: typeof a) => ({
  ...next.known,
  yesKey: by.known.key,
  yesSignature: by.sign(
    ["mate-browser-yes-v1", owner.userId, by.known.key, next.known.key, next.known.number].join(
      "|",
    ),
  ),
});
const signed = (fields: object, project = "p") => {
  const payload = Buffer.concat([Buffer.of(1, 0, 0, 0, 1), Buffer.from(JSON.stringify(fields))]);
  const signature = NodeCrypto.sign(
    null,
    Buffer.concat([Buffer.from("mate-word-v1|" + project + "|"), payload]),
    hq.privateKey,
  );
  return ["w1", payload.toString("base64url"), signature.toString("base64url")].join(".");
};
const computer = (extra: Partial<DoorOptions> = {}) => {
  const disk = { file: undefined as string | undefined, full: false };
  const time = { now: 0 };
  const start = () =>
    makeDoor("root", {
      projectId: "p",
      computerId: "c",
      mate: "Ellis",
      computer: "computer",
      now: () => time.now,
      keys: () => ({ keys: [{ kid: 1, publicKey }], refuseUnsigned: true }),
      stopped: () => undefined,
      stoppedHere: () => false,
      goOn: () => undefined,
      rights: () => "files",
      end: () => null,
      read: () => disk.file,
      put: (_, text) => {
        if (disk.full) throw Object.assign(new Error(), { code: "ENOSPC" });
        disk.file = text;
      },
      ...extra,
    });
  let door = start();
  let unguard = door.guarded();
  const answer = (fields: object = {}, q = door.question()!) =>
    door.word(
      signed({
        projectId: "p",
        since: null,
        ...q,
        number: 1,
        inForce: true,
        owner,
        reasons: [],
        browsers: [a.known],
        ...fields,
      }),
    );
  const ask = (reasons: object[] = [change], fields: object = {}) => {
    door.closing(closing);
    return answer({ number: 2, reasons, ...fields });
  };
  const here = () => ({ here: true as const, random: door.challenge()!.random });
  return {
    get door() {
      return door;
    },
    restart: () => {
      door = start();
      unguard = door.guarded();
      return door;
    },
    guard: () => (unguard = door.guarded()),
    unguard: () => unguard(),
    answer,
    ask,
    here,
    disk,
    time,
  };
};

// witness: apps/server/src/zerops/computer/host/door.ts | body.random !== q.random → false
it("DOOR-WORD: Only HQ's word for this Mate and this unanswered question can open the computer.", async () => {
  const t = computer();
  const q = t.door.question()!;
  expect(Buffer.from(q.random, "base64url")).toHaveLength(32);
  const body = {
    projectId: "p",
    ...q,
    since: null,
    owner,
    number: 1,
    inForce: true,
    reasons: [],
    browsers: [],
  };
  const good = signed(body);
  const kept = t.disk.file;
  for (const wrong of [
    signed({ ...body, random: "other" }),
    signed({ ...body, since: 0 }),
    signed({ ...body, projectId: "other" }),
    signed(body, "other"),
    good.replace("w1.", "m1."),
    good + "=",
    signed({ ...body, reasons: null }),
  ]) {
    expect(await t.door.word(wrong)).toBeTruthy();
    expect(t.disk.file).toBe(kept);
  }
  expect(await t.door.word(good)).toBeUndefined();
  t.door.sight();
  expect(await t.door.word(good)).toBeTruthy();
  expect(t.door.open()).toBe(false);
  expect(await t.answer({ gone: true })).toBe("gone");
});

// witness: apps/server/src/zerops/computer/host/door.ts | previous.since !== owner.since → false
it("DOOR-OWNER: Even the same user taking ownership again ends the connection, once the computer is in force.", async () => {
  const t = computer();
  await t.answer({ inForce: false });
  t.door.sight();
  expect(await t.answer({ inForce: false, owner: { ...owner, userId: "before" } })).toBeUndefined();
  t.door.sight();
  await t.answer();
  t.restart();
  expect(await t.answer({ owner: { ...owner, since: visit.began } })).toBeUndefined();
  t.restart();
  expect(await t.answer({ owner: { ...owner, since: visit.seen } })).toBe("owner");
  expect(t.door.open()).toBe(false);
});

// An idle computer hears of the switch from the word this very entry brings.
// witness: apps/server/src/zerops/computer/host/door.ts | .filter((r) => asks(r, live, owner)) → .filter((r) => !first && asks(r, live, owner))
it("DOOR-FIRSTIN: The first person in after the door is put in force closes the computer; breaks: they come in unasked and nobody hears of it.", async () => {
  const t = computer();
  await t.answer({ inForce: false });
  await t.ask([change]);
  expect(t.door.open()).toBe(false);
  expect(t.door.why()?.state).toBe("closed");
  expect(t.door.challenge()?.numbers).toEqual([change.number]);
  t.door.yes(t.here());
  expect(t.door.open()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | record.inForce && event.visit && → event.visit &&
it("DOOR-FIRSTVISIT: Someone counted before the switch is asked about when they connect again; breaks: whoever came in during the counting stays let in without a yes.", async () => {
  const t = computer();
  const came = { ...entry, visits: [{ ...visit, id: "z:2:100" }] };
  await t.answer({ inForce: false });
  await t.ask([came], { inForce: false });
  t.door.closing({ ...closing, kind: "ssh", way: "ssh", visit: "z:2" });
  await vi.waitFor(() => expect(t.door.wants()).toBe(true));
  await t.answer({ number: 3, reasons: [{ ...came, number: 3 }] });
  expect(t.door.why()?.state).toBe("closed");
});

// witness: apps/server/src/zerops/computer/host/door.ts | !body.inForce && record.inForce → false
it("DOOR-FORCE: What was counted before the switch asks nothing, and no older Mate can undo it.", async () => {
  const t = computer();
  await t.answer({ inForce: false, browsers: [b.known] });
  t.door.cannotAsk();
  expect(t.door.open()).toBe(true);
  await t.ask([change], { inForce: false });
  t.door.sight();
  await t.answer({ number: 2 });
  expect(t.door.open()).toBe(true);
  t.restart();
  expect(t.door.cuts()).toBe(true);
  t.door.cannotAsk();
  expect(t.door.why()?.state).toBe("cannot");
  t.door.sight();
  await t.answer({ inForce: false, number: 2 });
  expect(t.door.open()).toBe(false);
  t.restart();
  expect(t.door.question()?.since).toBe(2);
});

// witness: apps/server/src/zerops/computer/host/door.ts | q.heard !== heard → false
it("DOOR-ORDER: Work waits for a word asked after the latest closing or watcher restart.", async () => {
  const t = computer();
  await t.answer();
  t.door.sight();
  const q = t.door.question()!;
  const ready = t.door.ready(10000);
  t.door.closing(closing);
  await t.answer({}, q);
  expect(t.door.cuts()).toBe(true);
  expect(t.door.wants()).toBe(true);
  await t.answer();
  expect(await ready).toBe(true);
  t.door.sight();
  const old = t.door.question()!;
  t.door.sight();
  await t.answer({}, old);
  expect(t.door.open()).toBe(false);
  t.door.failed("watcher_silent");
  expect(t.door.why()?.words).toContain("Trying again");
});

// witness: apps/server/src/zerops/computer/host/door.ts | !!guard && !needed && !problem → !needed && !problem
it("DOOR-GUARD: The computer is open only while somebody who hears of entries hands them on; breaks: an entry nobody tells it of, over a link from before the Mate's update or while the watcher is away, and the next work begins.", async () => {
  const t = computer();
  await t.answer();
  expect(t.door.open()).toBe(true);
  t.unguard();
  expect(t.door.open()).toBe(false);
  expect(t.door.cuts()).toBe(true);
  t.time.now += 5000;
  await t.answer();
  expect(t.door.open()).toBe(false);
  expect(t.door.said()).toMatchObject({ state: "asking", asked: undefined });
  t.time.now += 15000;
  expect(t.door.said()).toMatchObject({
    state: "cannot",
    words: "We can't ask who came in. Trying again.",
  });
  t.guard();
  expect(t.door.open()).toBe(false);
  await t.answer({ number: 2, reasons: [entry] });
  expect(t.door.said()).toMatchObject({ state: "closed", reasons: [{ number: 2 }] });
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (guard !== mine) return; → if (!guard) return;
it("DOOR-GUARDNEW: An entry while its watcher was away is heard of before anything begins, and the end of an older link changes nothing; breaks: the computer opens by a word from before whoever guards it now.", async () => {
  const t = computer();
  await t.answer();
  const older = t.unguard;
  const end = t.guard();
  expect(t.door.open()).toBe(false);
  const q = t.door.question()!;
  t.guard();
  await t.answer({}, q);
  expect(t.door.open()).toBe(false);
  await t.answer();
  expect(t.door.open()).toBe(true);
  end();
  expect(t.door.open()).toBe(true);
  older();
  expect(t.door.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | !hears && options.keepOpen?.() === true → false
it("DOOR-KEEPOPEN: With Keep it open a copy goes on while a colleague comes in, the watcher restarts or HQ is away; breaks: each visit cuts it, though its person said it stays open.", async () => {
  let keep = true;
  const t = computer({ keepOpen: () => keep });
  await t.answer();
  await t.door.closing({ kind: "visit", number: 2, at, way: "zerops" });
  expect([t.door.open(), t.door.cuts()]).toEqual([true, false]);
  t.door.question();
  t.door.failed("watcher_silent");
  t.unguard();
  t.time.now += 30_000;
  expect([t.door.open(), t.door.cuts()]).toEqual([true, false]);
  keep = false;
  expect(t.door.open()).toBe(false);
  keep = true;
  t.guard();
  await t.answer({ number: 2, reasons: [entry] });
  expect(t.door.open()).toBe(true);
  t.door.closing(closing);
  expect(t.door.open()).toBe(true);
  expect(
    await t.answer(
      { number: 3, owner: { ...owner, userId: "next" } },
      (t.door.closing(change), t.door.question()!),
    ),
  ).toBe("owner");
  expect(t.door.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (!unasked) { → {
// witness: apps/server/src/zerops/computer/host/door.ts | (!open() && (needed || disabled || problem || proofs || unheard())) || → needed ||
it("DOOR-KEEPOPENSTOP: With Keep it open a Stop is lifted also while HQ or the watcher is away, and the word it waits for is asked all the same; breaks: neither the page nor that computer can let the Mate go on until HQ is back, or the press hides who came in.", async () => {
  const stops: (number | undefined)[] = [];
  let stopped: number | undefined;
  const t = computer({
    keepOpen: () => true,
    stopped: () => stopped,
    goOn: (at) => (stops.push(at), (stopped = undefined)),
  });
  await t.answer();
  t.unguard();
  t.door.question();
  t.door.failed("watcher_silent");
  stopped = 7;
  expect(t.door.challenge()?.stopped).toBe(7);
  expect(t.door.yes(t.here())).toBeUndefined();
  expect(stops).toEqual([7]);
  t.time.now += 60_000;
  expect(t.door.wants()).toBe(true);
  await t.answer({ number: 2, reasons: [change] });
  stopped = 8;
  expect(t.door.challenge()).toMatchObject({ stopped: 8, reasons: [] });
});

// witness: apps/server/src/zerops/computer/host/door.ts | requireWord(0, true); → requireWord();
it("DOOR-KEEPOPENAWAY: A computer kept open that was off asks once who came before anything begins; breaks: a Mate that got another owner meanwhile begins work there.", async () => {
  const t = computer({ keepOpen: () => true });
  await t.answer();
  t.door.sight();
  expect(t.door.open()).toBe(false);
  await t.answer();
  expect(t.door.open()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (!onDisk) options.unsaved?.(true); →
it("DOOR-FIRSTFULL: On a full disk the first word in force holds the next start stopped until it is saved; breaks: started again, the computer only counts and is open to whoever came in.", async () => {
  const said: boolean[] = [];
  const t = computer({ unsaved: (lacks) => said.push(lacks) });
  await t.answer({ inForce: false });
  t.disk.full = true;
  t.door.sight();
  expect(await t.answer()).toContain("full");
  expect(said.at(-1)).toBe(true);
  t.disk.full = false;
  t.door.closing(closing);
  expect(said.at(-1)).toBe(false);
  await t.answer();
  t.disk.full = true;
  said.length = 0;
  t.door.closing(closing);
  expect(said).toEqual([]);
});

// witness: apps/server/src/zerops/computer/host/door.ts | delay * 2 → delay
it("DOOR-WAIT: A lost question expires and failures back off until somebody else comes in.", async () => {
  vi.useFakeTimers();
  try {
    const t = computer();
    await t.answer();
    t.door.sight();
    const q = t.door.question()!;
    expect(t.door.question()).toBeUndefined();
    t.time.now = 120000;
    expect(t.door.question()?.random).not.toBe(q.random);
    for (const ms of [1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]) {
      t.door.failed("watcher_silent");
      t.time.now += ms - 1;
      expect(t.door.wants()).toBe(false);
      t.time.now++;
      expect(t.door.question()).toBeDefined();
    }
    t.door.failed("watcher_silent");
    t.door.closing(closing);
    expect(t.door.wants()).toBe(true);
    const ready = t.door.ready(50);
    vi.advanceTimersByTime(50);
    expect(await ready).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | reason.undecided === true → true
it("DOOR-REASONS: Only unresolved visits, knocks and changes by somebody else ask, a new browser never, and with Keep it open nothing does; breaks: the person signs in on a new phone and their computer closes.", async () => {
  for (const [reason, asks] of [
    [entry, true],
    [{ ...entry, visits: [] }, true],
    [{ ...entry, visitsMore: true }, true],
    [{ ...change, kind: "operator_entry" }, false],
    [{ ...change, kind: "mate_knocked" }, false],
    [{ ...change, kind: "mate_knocked", undecided: true }, true],
    [change, true],
    [{ ...change, kind: "future" }, true],
    [{ ...change, kind: "browser" }, false],
  ] as const)
    for (const keep of [false, true]) {
      const t = computer({ keepOpen: () => keep });
      await t.answer();
      await t.ask([reason]);
      expect(t.door.open(), JSON.stringify({ reason, keep })).toBe(!asks || keep);
    }
});

// witness: apps/server/src/zerops/computer/host/door.ts | const reasons = body.reasons → const reasons = record.reasons.concat(body.reasons)
it("DOOR-KNOCK: A later verdict replaces a pending knock even after a restart.", async () => {
  const t = computer();
  await t.answer();
  t.door.closing(closing);
  const ready = t.door.ready(10000);
  const knock = { ...change, kind: "mate_knocked" };
  await t.answer({ number: 2, reasons: [{ ...knock, undecided: true }] });
  expect(await ready).toBe(false);
  const old = t.here();
  t.restart();
  expect(t.door.said().reasons).toHaveLength(1);
  expect(t.door.yes(old)).toBeTruthy();
  expect(t.door.question()?.since).toBe(1);
  t.restart();
  await t.answer({ number: 2, reasons: [knock] });
  expect(t.door.open()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | random !== current.random → false
it("DOOR-PRESS: A press covers exactly the displayed reasons, rights and loan end, once.", async () => {
  let rights = "files",
    end = 1;
  const t = computer({ rights: () => rights, end: () => end });
  await t.answer();
  await t.ask();
  const old = t.here();
  t.door.closing(closing);
  expect(t.door.yes(old)).toContain("Somebody else");
  await t.answer({ number: 3, reasons: [change, { ...entry, number: 3 }] });
  const press = t.here();
  expect(t.door.yes(old)).toContain("Somebody else");
  rights = "programs";
  expect(t.door.yes(press)).toContain("What Ellis");
  const next = t.here();
  end++;
  expect(t.door.yes(next)).toContain("What Ellis");
  const last = t.here();
  expect(t.door.yes(last)).toBeUndefined();
  expect(t.door.yes(last)).toBeTruthy();
});

// witness: apps/server/src/zerops/computer/host/door.ts | while (added) → if (added)
it("DOOR-CHAIN: Only a live chain to an anchor can sign for a different browser.", async () => {
  const t = computer();
  await t.answer();
  const press = (who: typeof a, id = "c") => {
    const asked = t.door.challenge()!;
    return t.door.yes({
      random: asked.random,
      key: who.known.key,
      signature: who.sign(computerDoorYesText("p", id, asked)),
    });
  };
  await t.ask([change], { browsers: [confirmed(b, c), confirmed(a, b), a.known] });
  expect(press(c)).toBeUndefined();
  await t.ask([{ ...change, number: 3 }], { number: 3, browsers: [c.known] });
  expect(press(a)).toContain("doesn't know");
  expect(press(b)).toContain("doesn't know");
  expect(press(c, "other")).toContain("doesn't know");
  expect(press(c)).toBeUndefined();
  await t.ask([{ ...change, number: 4 }], { number: 4, browsers: [b.known] });
  expect(press(b)).toContain("doesn't know");
  expect(press(c)).toContain("doesn't know");
  expect(t.door.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | more: body.more === true → more: false
it("DOOR-PAGES: A yes settles one page and only its SSH visits carry over.", async () => {
  const t = computer();
  await t.answer();
  await t.ask([entry], { more: true });
  t.door.yes(t.here());
  expect(t.door.open()).toBe(false);
  expect(t.door.wants()).toBe(true);
  t.restart();
  const q = t.door.question()!;
  expect(q.since).toBe(2);
  await t.answer({ number: 3, reasons: [{ ...entry, number: 3 }] }, q);
  expect(t.door.open()).toBe(true);
  await t.ask([{ ...entry, number: 4, way: "terminal" }], { number: 4 });
  expect(t.door.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | delete next.wanted; →
it("DOOR-WANTED: A chat asks for its person only after the Mate was refused, also after a restart, until they open it; breaks: every chat asks at each entry, or the one that waits never does", async () => {
  const t = computer();
  await t.answer();
  await t.ask();
  expect(t.door.said().wanted).toBeUndefined();
  t.door.want();
  expect(t.door.said().wanted).toBe(true);
  t.restart();
  await t.answer({ number: 2, reasons: [change] });
  expect(t.door.said().wanted).toBe(true);
  t.door.yes(t.here());
  expect(t.door.open()).toBe(true);
  await t.ask([{ ...change, number: 3 }], { number: 3 });
  expect(t.door.said()).toMatchObject({ state: "closed" });
  expect(t.door.said().wanted).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/door.ts | from <= began && to → to
it("DOOR-HELD: Twenty own logins pass, also from the record after a restart, and a visit outside the held time asks.", async () => {
  let answers = true;
  const t = computer({ prove: async () => (answers ? 15000 : undefined) });
  await t.answer();
  t.door.held.up(address, 5000);
  t.door.held.seen("::ffff:" + address, 15000);
  for (let number = 1; number <= 20; number++)
    await t.door.closing({ kind: "visit", way: "ssh", address, at, number, visit: "c:1" });
  expect(t.door.open()).toBe(true);
  t.door.held.gone(address, 30000);
  answers = false;
  t.restart();
  await t.answer({ number: 2, reasons: [entry] });
  expect(t.door.open()).toBe(true);
  for (const [began, seen] of [
    [-6000, 11000],
    [10000, 14000],
    [16000, 18000],
  ] as const) {
    await t.ask(
      [
        {
          ...entry,
          number: 3,
          visits: [{ ...visit, began: new Date(began), seen: new Date(seen) }],
        },
      ],
      { number: 3 },
    );
    expect(t.door.open()).toBe(false);
  }
  t.door.held.up("2001:db8::1", 5000);
  t.door.held.seen("2001:0db8::1", 15000);
  await t.ask([{ ...entry, number: 3, visits: [{ ...visit, address: "2001:db8::1" }] }], {
    number: 3,
  });
  expect(t.door.open()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | now() < grace → false
it("DOOR-JUDGING: A pending proof holds new work for two seconds and a computer has at most twelve before a cut.", async () => {
  vi.useFakeTimers();
  try {
    const t = computer({ prove: () => new Promise(() => {}) });
    await t.answer();
    t.door.held.up(address, 0);
    const proof = t.door.closing({ ...closing, kind: "entry", way: "ssh", address });
    expect(t.door.why()?.state).toBe("judging");
    expect(t.door.cuts()).toBe(false);
    t.time.now = 2000;
    await vi.advanceTimersByTimeAsync(2000);
    await proof;
    expect(t.door.cuts()).toBe(true);
    await t.answer();
    t.door.closing({ ...closing, kind: "entry", computer: true });
    expect(t.door.cuts()).toBe(false);
    t.time.now += 12000;
    expect(t.door.cuts()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (at === undefined || !holds()) return false; → return false;
it("DOOR-PROOF: A fresh answer proves the current interface back to its start without clearing another closing.", async () => {
  const t = computer({ prove: async () => 15000, ownWay: () => "2001:db8::1" });
  await t.answer();
  t.door.held.up(address, 0);
  t.door.held.up("2001:db8::1", 0);
  await t.door.closing({ ...closing, kind: "entry", way: "ssh", address });
  expect(t.door.open()).toBe(true);
  await t.door.closing({ ...closing, kind: "entry", way: "ssh", address: "2001:0db8::1" });
  expect(t.door.open()).toBe(true);
  t.door.held.gone(address, 16000);
  t.door.held.up(address, 17000);
  const pending = t.door.closing({ ...closing, kind: "entry", way: "ssh", address, at: 20000 });
  t.door.closing(closing);
  await pending;
  expect(t.door.cuts()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | from === canonical(address ?? "") → true
it("DOOR-MINE: A visit proven at its login stays this computer's after its address is gone, until another connection or address joins it.", async () => {
  let here = true;
  const t = computer({ prove: async () => (here ? 11000 : undefined) });
  await t.answer();
  t.door.held.up(address, 0);
  await t.door.closing({ kind: "visit", way: "ssh", address, at, number: 7, visit: "c:5" });
  t.door.held.gone(address, 12000);
  here = false;
  t.restart();
  const long = { ...visit, id: "c:5:1", newest: 7, seen: new Date(90000).toISOString() };
  let number = 1;
  for (const [change, open] of [
    [{}, true],
    [{ newest: 8 }, false],
    [{ id: "c:55:1" }, false],
    [{ address: "10.0.0.2" }, false],
    [{ address: null }, false],
  ] as const) {
    number++;
    await t.ask([{ ...entry, number, visits: [{ ...long, ...change }] }], { number });
    expect(t.door.why()?.state, JSON.stringify(change)).toBe(open ? undefined : "closed");
    t.restart();
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (await answers(key, began)) live.add(key) → await answers(key, began)
it("DOOR-LIVE: A login that lasts past the last proof is proven again before the word is taken.", async () => {
  let answers = true;
  const t = computer({ prove: async () => (answers ? 12000 : undefined) });
  await t.answer();
  t.door.held.up(address, 0);
  t.door.held.seen(address, 10500);
  await t.ask([entry]);
  expect(t.door.open()).toBe(true);
  answers = false;
  const later = { ...visit, seen: new Date(99000).toISOString() };
  await t.ask([{ ...entry, number: 3, visits: [later] }], { number: 3 });
  expect(t.door.why()?.state).toBe("closed");
});

// witness: apps/server/src/zerops/computer/host/door.ts | since - AWAY_MS → since
it("DOOR-UPDATE: The connector starting again, also after a night, keeps what it proved, and a longer absence does not.", async () => {
  for (const [away, open] of [
    [90_000, true],
    [11 * 3_600_000, true],
    [13 * 3_600_000, false],
  ] as const) {
    const t = computer({ prove: async () => 11000 + away });
    await t.answer();
    t.door.held.up(address, 0);
    t.door.held.seen(address, 11000);
    t.door.held.keep();
    t.restart();
    t.door.held.seen(address, 11000 + away);
    await t.answer({
      number: 2,
      reasons: [{ ...entry, visits: [{ ...visit, seen: new Date(11000 + away).toISOString() }] }],
    });
    expect(t.door.open(), String(away)).toBe(open);
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | ? Math.max(from, record.settled) → ? from
it("DOOR-RELINK: This computer connecting again inside a visit older than its hold closes nothing, also from a record of an earlier release; breaks: an update of ours closes the person's own computer and rings them.", async () => {
  for (const [legacy, here, address, open] of [
    [false, true, visit.address, true],
    [true, true, visit.address, true],
    [false, false, visit.address, false],
    [false, true, "10.0.0.9", false],
  ] as const) {
    let proof: number | undefined = 60_000;
    const t = computer({ prove: async (from) => (from === visit.address ? proof : undefined) });
    t.door.held.up(visit.address, 50_000);
    t.door.held.seen(visit.address, 60_000);
    await t.answer();
    if (legacy) {
      const { settled: _, ...kept } = JSON.parse(t.disk.file!);
      t.disk.file = JSON.stringify(kept);
    }
    t.restart();
    proof = here ? 100_500 : undefined;
    const again = {
      ...visit,
      address,
      newest: 1015,
      began: new Date(10_000).toISOString(),
      seen: new Date(100_000).toISOString(),
    };
    await t.answer({ number: 2, reasons: [{ ...entry, visits: [again] }] });
    expect(t.door.open(), JSON.stringify([legacy, here, address])).toBe(open);
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | NOTICED_MS = 10_000 → NOTICED_MS = 0
it("DOOR-WAKE: The connection a computer makes as it wakes is its own though it noticed its address after; breaks: a laptop opened in the morning closes itself.", async () => {
  for (const [noticed, open] of [
    [at + 3_000, true],
    [at + 30_000, false],
  ] as const) {
    const t = computer({ prove: async () => noticed + 1_000 });
    await t.answer();
    t.door.held.up(address, noticed);
    await t.ask([entry]);
    expect(t.door.open(), String(noticed)).toBe(open);
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | silent && ++unproved < PROOF_TRIES → false
it("DOOR-BUSYMATE: An address this computer has is asked about again while the Mate does not answer, and five times at most; breaks: a Mate just restarted closes the computer as a stranger's, or a visit from that address never closes.", async () => {
  for (const [answersAt, open] of [
    [3, true],
    [9, false],
  ] as const) {
    let word = 0;
    const t = computer({
      prove: async () => (word >= answersAt ? 12_000 : undefined),
      has: () => true,
    });
    await t.answer();
    t.door.held.up(address, 0);
    t.door.closing(closing);
    const states: (string | undefined)[] = [];
    while (t.door.wants() && word < 9) {
      word++;
      await t.answer({ number: 2, reasons: [entry] });
      states.push(t.door.why()?.state);
      t.time.now += 2_000;
    }
    expect(states).toEqual(
      open ? ["asking", "asking", undefined] : ["asking", "asking", "asking", "asking", "closed"],
    );
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | else unreadable = true → else unreadable = false
it("DOOR-DISK: A broken record and a full disk at closing, opening or a yes keep the computer shut across restarts.", async () => {
  const t = computer();
  await t.answer();
  t.disk.full = true;
  t.door.closing(closing);
  expect(t.door.why()?.words).toContain("full");
  expect(t.restart().cuts()).toBe(true);
  await t.answer();
  expect(t.door.open()).toBe(false);
  t.disk.full = false;
  await t.ask();
  t.disk.full = true;
  expect(t.door.yes(t.here())).toContain("full");
  expect(t.restart().said().reasons).toHaveLength(1);
  t.disk.file = "{}";
  t.disk.full = false;
  t.restart();
  expect(t.door.why()?.state).toBe("cannot");
  expect(t.door.open()).toBe(false);
  expect(t.door.question()?.since).toBe(0);
  t.restart();
  await t.answer({ unknown: true, number: 9, reasons: [change] });
  expect(t.door.yes(t.here())).toBeUndefined();
  expect(t.restart().cuts()).toBe(true);
  await t.answer({ number: 9 });
  expect(t.door.open()).toBe(true);
  t.disk.file = "{}";
  t.restart();
  await t.answer({ inForce: false, number: 9 });
  expect(t.door.open()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | byKind[kind] ?? 0 → 0
it("DOOR-COUNT: Counting survives a failed write, asks nobody and reports only days and counts.", async () => {
  const t = computer();
  await t.answer({ inForce: false });
  t.disk.full = true;
  await t.ask([change, { ...entry, number: 3 }, { ...change, number: 4, kind: "private" }], {
    number: 4,
    inForce: false,
  });
  t.time.now += 86400000;
  t.disk.full = false;
  await t.ask(
    [
      { ...entry, number: 5 },
      { ...change, number: 6 },
    ],
    { number: 6, inForce: false },
  );
  expect(t.door.cuts()).toBe(false);
  expect(t.door.challenge()).toBeUndefined();
  expect(await t.door.ready(100)).toBe(true);
  expect(t.restart().counted()).toEqual({
    days: 2,
    byKind: { mate_entered: 1, mate_deployed: 2, other: 1 },
  });
});

// witness: apps/server/src/zerops/computer/host/door.ts | Math.max(cutoff, from) → from
it("DOOR-HISTORY: An interface held for over thirty days no longer proves visits outside that history.", async () => {
  const t = computer();
  await t.answer();
  t.door.held.up(address, 0);
  t.door.held.seen(address, 31 * 86400000);
  t.restart();
  await t.answer({ number: 2, reasons: [entry] });
  expect(t.door.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | next.visits = [...visits].slice(-200) → next.visits = [...visits]
it("DOOR-VISITS: The latest two hundred SSH visits pass again only when the word names all visitors.", async () => {
  const t = computer();
  await t.answer();
  const visits = Array.from({ length: 201 }, (_, i) => ({ ...visit, id: String(i) }));
  const reasons = Array.from({ length: 11 }, (_, i) => ({
    ...entry,
    number: i + 2,
    visits: visits.slice(i * 20, i * 20 + 20),
  }));
  await t.ask(reasons, { number: 12 });
  t.door.yes(t.here());
  t.restart();
  await t.answer({ number: 13, reasons: [{ ...entry, number: 13, visits: visits.slice(-1) }] });
  expect(t.door.open()).toBe(true);
  for (const fields of [
    { visits: visits.slice(0, 1) },
    { visits: visits.slice(-1), visitsMore: true },
    { visits: [...visits.slice(-1), visit] },
  ]) {
    await t.ask([{ ...entry, ...fields, number: 14 }], { number: 14 });
    expect(t.door.why()?.state).toBe("closed");
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (first) record = next → if (!first) record = next
it("DOOR-FIRST: A failed first write keeps enforcement on until a fresh word can be saved.", async () => {
  const t = computer();
  t.disk.full = true;
  await t.answer();
  expect(t.door.open()).toBe(false);
  t.disk.full = false;
  await t.answer({ inForce: false });
  expect(t.door.open()).toBe(false);
  t.door.sight();
  await t.answer();
  expect(t.door.open()).toBe(true);
  expect(t.restart().open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (record.inForce && needed && (unanswered || !problem)) → if (record.inForce && (unanswered || !problem))
it("DOOR-REFRESH: A failed refresh leaves an existing question answerable and a later verdict can withdraw it.", async () => {
  const t = computer();
  await t.answer();
  await t.ask([{ ...change, kind: "mate_knocked", undecided: true }]);
  const before = t.here();
  t.door.question();
  t.door.failed("watcher_silent");
  expect(t.door.challenge()?.random).toBe(before.random);
  t.time.now += 1000;
  await t.answer({ number: 2, reasons: [] });
  expect(t.door.open()).toBe(true);
  expect(t.door.yes(before)).toBeTruthy();
});

// witness: apps/server/src/zerops/computer/host/door.ts | current.stopped !== stopped → false
it("DOOR-STOP: One yes covers the latest Stop and the reasons, and only the computer lifts its own Stop.", async () => {
  let stopped: number | undefined = 1;
  let local = false;
  const t = computer({
    stopped: () => stopped,
    stoppedHere: () => local,
    goOn: (n) => {
      expect(n).toBe(stopped);
      stopped = undefined;
      return undefined;
    },
  });
  await t.answer();
  const first = t.door.challenge();
  expect(first?.stopped).toBe(1);
  stopped = 2;
  expect(t.door.challenge()?.random).not.toBe(first?.random);
  await t.ask();
  expect(t.door.here().closedFor).toEqual([2]);
  const asked = t.door.said().asked!;
  const yes = {
    random: asked.random,
    key: a.known.key,
    signature: a.sign(computerDoorYesText("p", "c", asked)),
  };
  local = true;
  expect(t.door.yes(yes)).toContain("Press it there");
  local = false;
  t.disk.full = true;
  expect(t.door.yes(yes)).toContain("full");
  expect(stopped).toBe(2);
  expect(t.door.said().reasons).toEqual([change]);
  t.disk.full = false;
  await t.answer({ number: 2, reasons: [change] });
  local = true;
  expect(t.door.yes(t.here())).toBeUndefined();
  expect(stopped).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/ownAddresses.ts | date + 999 - t0 → date - t0
it("DOOR-CLOCK: An address counts from the latest possible start to the earliest proof, on either side of the server clock.", () => {
  expect(clockBounds(11000, 10100, 10300)).toEqual({ lower: 700, upper: 1899 });
  expect(clockBounds(9000, 10100, 10300)).toEqual({ lower: -1300, upper: -101 });
});

// witness: apps/server/src/zerops/computer/host/stop.ts | here = pressedHere || (here && held !== undefined) → here = pressedHere
it("DOOR-ADMIT: Work waits during judging, a cut ends both streams, and another Stop cannot move a local Stop to the web.", async () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "door-"));
  try {
    let stop: Stop;
    const t = computer({
      stopped: () => stop.held(),
      stoppedHere: () => stop.here(),
      goOn: (n) => stop.goOn(n),
    });
    stop = makeStop(root, undefined, undefined, t.door);
    await t.answer();
    const cuts: boolean[] = [];
    for (const read of [true, false])
      stop.lend({ close: () => cuts.push(read), on: () => {} }, read);
    await t.door.closing({ ...closing, computer: true });
    const waiting = stop.admit();
    expect([waiting(), waiting(true), stop.look(), cuts]).toEqual([false, true, false, []]);
    expect(stop.why()).toContain("minute");
    await t.answer();
    expect(waiting()).toBe(true);
    await t.ask();
    stop.look();
    expect(cuts.sort()).toEqual([false, true]);
    expect(waiting(true)).toBe(false);
    stop.press();
    const sign = () => {
      const asked = t.door.said().asked!;
      return {
        random: asked.random,
        key: a.known.key,
        signature: a.sign(computerDoorYesText("p", "c", asked)),
      };
    };
    expect(t.door.yes(sign())).toBeUndefined();
    expect([waiting(), stop.admit()()]).toEqual([false, true]);
    stop.press(true);
    stop.press();
    expect(t.door.yes(sign())).toContain("Press it there");
    expect(makeStop(root).here()).toBe(true);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

const theirs = { ...visit, key: "laptop" };
const viaLaptop = { ...entry, visits: [theirs] };

// witness: apps/server/src/zerops/computer/host/door.ts | case "mate_unwatched": → case "none":
// witness: apps/server/src/zerops/computer/host/door.ts | by.userId !== owner?.userId → true
it("DOOR-CLEARLY: The computer closes for a change only when Zerops names somebody else than the Mate's owner, and never for a time nobody watched; breaks: a restart of the server at night, or the owner's own deployment, closes it though nobody came in.", async () => {
  const cases: [object, boolean][] = [
    [{ kind: "mate_unwatched", by: undefined }, false],
    ...["mate_deployed", "mate_variables_changed", "mate_changing"].flatMap(
      (kind): [object, boolean][] => [
        [{ kind }, true],
        [{ kind, by: { kind: "person", userId: owner.userId } }, false],
        [{ kind, by: { kind: "person", userId: null } }, false],
        [{ kind, by: { kind: "mate" } }, false],
        [{ kind, by: undefined }, false],
      ],
    ),
  ];
  for (const [fields, closes] of cases) {
    const t = computer();
    await t.answer();
    await t.ask([{ ...change, ...fields }]);
    expect(t.door.open(), JSON.stringify(fields)).toBe(!closes);
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | press.device === true ? current.device : undefined; → current.device;
it("DOOR-DEVICE: Only the press that says it was him from his other computer makes that computer known, and it is known by its VPN key; breaks: a stranger let in once comes and goes unasked from then on, or whoever gets the deleted key's address does.", async () => {
  const t = computer();
  await t.answer();
  await t.ask([viaLaptop]);
  expect(t.door.challenge()?.device).toBe("laptop");
  t.door.yes(t.here());
  const again = (number: number, fields: object = {}) =>
    t.ask([{ ...viaLaptop, number, visits: [{ ...theirs, id: String(number), ...fields }] }], {
      number,
    });
  await again(3);
  expect(t.door.open()).toBe(false);
  expect(t.door.yes({ ...t.here(), device: true })).toBeUndefined();
  expect(t.door.said().devices).toBe(1);
  t.restart();
  await again(4, { address: "10.0.0.7" });
  expect(t.door.open()).toBe(true);
  for (const [number, key] of [
    [5, "stranger"],
    [6, null],
  ] as const) {
    await again(number, { key });
    expect(t.door.open()).toBe(false);
    t.door.yes(t.here());
  }
});

// witness: apps/server/src/zerops/computer/host/door.ts | keys.size === 1 && only → only
it("DOOR-DEVICEOFFER: That it was him is offered only where all that came is one device he can name, and nobody stopped the Mate; breaks: a yes to his own laptop lets somebody else in with it.", async () => {
  const other = { ...theirs, id: "other", key: "stranger" };
  for (const reasons of [
    [{ ...entry, visits: [theirs, other] }],
    [{ ...entry, visits: [theirs, { ...other, key: null }] }],
    [viaLaptop, { ...entry, number: 3, visits: [other] }],
    [viaLaptop, { ...change, number: 3 }],
    [{ ...viaLaptop, visitsMore: true }],
    [{ ...viaLaptop, way: "zerops" }],
  ]) {
    const t = computer();
    await t.answer();
    await t.ask(reasons, { number: 3 });
    expect(t.door.challenge()).toBeDefined();
    expect(t.door.challenge()?.device, JSON.stringify(reasons)).toBeUndefined();
    expect(t.door.yes({ ...t.here(), device: true })).toBeTruthy();
    expect(t.door.open()).toBe(false);
  }
  const t = computer({ stopped: () => 1 });
  await t.answer();
  await t.ask([viaLaptop]);
  expect(t.door.challenge()?.device).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/door.ts | visits: reason.visits.filter((visit) => !passes(reason, visit, live)) → visits: reason.visits
it("DOOR-DEVICEBESIDE: His laptop is offered also when this computer was on the server in the same hour, and only the laptop is told; breaks: he is asked about himself, and can never say the laptop is his.", async () => {
  const t = computer();
  t.door.held.up("10.0.0.2", 0);
  t.door.held.seen("10.0.0.2", 60_000);
  await t.answer();
  await t.ask([{ ...entry, visits: [{ ...visit, id: "own", address: "10.0.0.2" }, theirs] }]);
  expect(t.door.said().reasons.map(({ visits }) => visits?.map(({ id }) => id))).toEqual([
    ["visit"],
  ]);
  expect(t.door.challenge()?.device).toBe("laptop");
});

// witness: apps/server/src/zerops/computer/host/door.ts | computerDoorYesText(projectId, computerId, current, device) → computerDoorYesText(projectId, computerId, current)
it("DOOR-DEVICESIGNED: A browser signs that the device is his as a text of its own; breaks: the server between them turns a plain yes into a promise for good.", async () => {
  const t = computer();
  await t.answer();
  await t.ask([viaLaptop]);
  const asked = t.door.challenge()!;
  const press = (device?: string) => ({
    random: asked.random,
    key: a.known.key,
    signature: a.sign(computerDoorYesText("p", "c", asked, device)),
    device: true as const,
  });
  expect(t.door.yes(press())).toBeTruthy();
  expect(t.door.yes(press("stranger"))).toBeTruthy();
  expect(t.door.open()).toBe(false);
  expect(t.door.yes(press("laptop"))).toBeUndefined();
  expect(t.door.said().devices).toBe(1);
});

// witness: apps/server/src/zerops/computer/host/door.ts | ...record.visits, ...known] → ...record.visits]
it("DOOR-DEVICEGOESON: A running visit of his other computer closes nothing with each new connection it makes, until he takes the promise back; breaks: a copy from his laptop holds the Mate's work up at every file, or a computer he took back still comes and goes.", async () => {
  const t = computer();
  const long = { ...theirs, id: "z:7:100" };
  await t.answer();
  await t.ask([{ ...entry, visits: [long] }]);
  t.door.yes({ ...t.here(), device: true });
  await t.ask([{ ...entry, number: 3, visits: [{ ...long, id: "z:8:100" }] }], { number: 3 });
  const more = { ...closing, kind: "ssh", way: "ssh", visit: "z:8" };
  await t.door.closing(more);
  expect(t.door.open()).toBe(true);
  expect(t.door.forgetDevices()).toBe(true);
  expect(t.door.said().devices).toBeUndefined();
  await t.door.closing(more);
  await t.answer({ number: 4, reasons: [{ ...entry, number: 4, visits: [long] }] });
  expect(t.door.why()?.state).toBe("closed");
});

// witness: apps/server/src/zerops/computer/host/door.ts | known ? start + DEVICE_SAID_MS : 0 → 0
it("DOOR-DEVICECOMES: While a visit can still be his other computer's, only new work waits, for a minute at most; breaks: a copy on its way is cut each time his laptop comes, or a stranger's entry cuts nothing while HQ is silent.", async () => {
  const t = computer();
  await t.answer();
  const comes = (visit: string) =>
    t.door.closing({ ...closing, kind: "ssh", way: "ssh", address: theirs.address, visit });
  await comes("z:1");
  expect(t.door.cuts()).toBe(true);
  await t.answer({ number: 2, reasons: [{ ...entry, visits: [{ ...theirs, id: "z:1:100" }] }] });
  t.door.yes({ ...t.here(), device: true });
  await comes("z:2");
  const waits = () => [t.door.open(), t.door.cuts(), t.door.why()?.state];
  expect(waits()).toEqual([false, false, "judging"]);
  t.door.question();
  t.door.failed("zerops_unavailable");
  expect(waits()).toEqual([false, false, "judging"]);
  t.time.now += 1000;
  await t.answer({
    number: 3,
    reasons: [{ ...entry, number: 3, visits: [{ ...theirs, id: "z:2:100" }] }],
  });
  expect(t.door.open()).toBe(true);
  await comes("z:3");
  await t.answer({
    number: 4,
    reasons: [{ ...entry, number: 4, visits: [{ ...theirs, id: "z:3:100", key: "stranger" }] }],
  });
  expect(t.door.why()?.state).toBe("closed");
  expect(t.door.cuts()).toBe(true);
  t.door.yes(t.here());
  await comes("z:4");
  t.time.now += 59_999;
  expect(t.door.cuts()).toBe(false);
  t.time.now += 1;
  expect(t.door.cuts()).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/door.ts | latest !== unsaid → false
it("DOOR-DEVICEUNSAID: A visit HQ has not named yet is asked about again, and one it can't name closes; breaks: his laptop that connects twice in a row closes the computer, or a deleted key's visit never does.", async () => {
  const t = computer();
  await t.answer();
  await t.ask([{ ...entry, visits: [theirs] }]);
  t.door.yes({ ...t.here(), device: true });
  const comes = (visit: string) =>
    t.door.closing({ ...closing, kind: "ssh", way: "ssh", address: theirs.address, visit });
  const said = (
    number: number,
    id: string,
    newest: number,
    key: string | null,
    more: object[] = [],
  ) =>
    t.answer({
      number: number + 1,
      reasons: [{ ...entry, number, visits: [{ ...theirs, id, newest, key }] }, ...more],
    });
  await comes("z:2");
  for (const newest of [7, 8]) {
    await said(3, "z:2:100", newest, null);
    expect(t.door.why()?.state).toBe("judging");
    expect(t.door.wants()).toBe(false);
    t.time.now += 2000;
  }
  await said(3, "z:2:100", 8, theirs.key);
  expect(t.door.open()).toBe(true);
  await comes("z:5");
  await said(5, "z:5:100", 9, null, [{ ...change, number: 6 }]);
  expect(t.door.why()?.state).toBe("closed");
  t.door.yes(t.here());
  await comes("z:7");
  await said(7, "z:7:100", 10, null);
  expect(t.door.cuts()).toBe(false);
  t.time.now += 2000;
  await said(7, "z:7:100", 10, null);
  expect(t.door.why()?.state).toBe("closed");
});

// witness: apps/server/src/zerops/computer/host/door.ts | if (!device) next.visits = → next.visits =
it("DOOR-DEVICEASKAGAIN: Asking about his other computers again leaves a colleague's visit he let in; breaks: taking back his laptop closes the computer for a visit he already answered.", async () => {
  const t = computer();
  await t.answer();
  await t.ask([{ ...entry, visits: [{ ...theirs, id: "z:7:100" }] }]);
  t.door.yes({ ...t.here(), device: true });
  const colleague = { ...theirs, id: "z:9:100", key: "another key" };
  await t.ask([{ ...entry, number: 3, visits: [colleague] }], { number: 3 });
  t.door.yes(t.here());
  expect(t.door.forgetDevices()).toBe(true);
  const more = (visit: string) => t.door.closing({ ...closing, kind: "ssh", way: "ssh", visit });
  await more("z:9");
  expect(t.door.open()).toBe(true);
  await more("z:7");
  expect(t.door.open()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/door.ts | saved.devices === undefined → false
it("DOOR-COUNTED: What the counting release kept is read, and its counts begin again by today's rule; breaks: every connected computer stands closed after the update, or the counts tell of closings that no longer happen.", async () => {
  const t = computer();
  await t.answer({ inForce: false });
  await t.ask([change], { inForce: false });
  const { devices, ...before } = JSON.parse(t.disk.file!);
  expect(devices).toEqual([]);
  t.disk.file = JSON.stringify(before);
  t.restart();
  expect(t.door.open()).toBe(true);
  expect(t.door.counted()).toEqual({ days: 0, byKind: {} });
  expect(t.door.question()?.since).toBe(2);
});
