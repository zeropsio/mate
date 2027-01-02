// @effect-diagnostics globalDate:off globalTimers:off
/** What this computer lets one Mate begin. Only HQ can settle a closing, and only the computer keeps the answer. */
import type {
  ZeropsComputerDoor,
  ZeropsComputerDoorAsked as Challenge,
  ZeropsComputerDoorReason as Reason,
} from "@t3tools/contracts";
import { computerDoorYesText } from "@t3tools/shared/computerDoor";
import type { DoorClosing, DoorHere, DoorYes } from "../wire.ts";
import type { TicketKeys } from "../../ticketSignature.ts";

type Owner = { userId: string; since: string | null } | null;
type Browser = {
  key?: string;
  standing: string;
  number?: string;
  yesKey?: string;
  yesSignature?: string;
};
type Visit = NonNullable<Reason["visits"]>[number];
type Word = {
  projectId: string;
  random: string;
  since: number | null;
  gone?: boolean;
  number: number;
  unknown?: boolean;
  more?: boolean;
  inForce: boolean;
  owner: Owner;
  reasons: Reason[];
  browsers: Browser[];
};
type Press = DoorYes | { random: string; here: true; device?: true };
type Interval = { address: string; from: number; to: number };
type Kept = {
  since: number | null;
  number: number;
  owner: Owner;
  inForce: boolean;
  trusted: string[];
  visits: string[];
  /** The VPN keys of the person's other computers, each by their own press: such a visit asks nothing. */
  devices: string[];
  /** This computer's own visits, each with its address and the number of the last connection it made. */
  mine: [visit: string, address: string, number: number][];
  addresses: Interval[];
  /** The last proof of an own address before the word that settled all up to `since`, at the server's time. */
  settled?: number | undefined;
  reasons: Reason[];
  /** The Mate wanted to work here since it closed. */
  wanted?: boolean;
  more: boolean;
  started: number;
  days: number;
  byKind: Record<string, number>;
};
export interface DoorOptions {
  projectId: string;
  computerId: string;
  mate: string;
  computer: string;
  keys: () => Pick<TicketKeys, "keys">;
  rights: () => unknown;
  end: () => unknown;
  stopped: () => number | undefined;
  stoppedHere: () => boolean;
  goOn: (n: number) => string | undefined;
  keepOpen?: () => boolean;
  ownWay?: () => string | undefined;
  /** Asks the server from this address now: nothing for one this computer doesn't have. The server's time of the answer, in milliseconds. */
  prove?: (address: string) => Promise<number | undefined>;
  /** Whether this computer has the address now, proven or not. */
  has?: (address: string) => boolean;
  /** The disk lacks that the door is in force. */
  unsaved?: (lacks: boolean) => void;
  changed?: () => void;
  now?: () => number;
  read?: (file: string) => string | undefined;
  put?: (file: string, text: string) => void;
}
const fixed = (value: unknown) =>
  JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );

const cryptoOf = () => process.getBuiltinModule("node:crypto");
const random = () => cryptoOf().randomBytes(32).toString("base64url");
const decode = (text: string) => {
  const bytes = Buffer.from(text, "base64url");
  if (bytes.toString("base64url") !== text) throw new Error("Invalid base64url.");
  return bytes;
};
const signedBy = (raw: string, text: string, signature: string) => {
  try {
    const bytes = decode(raw);
    if (bytes.length !== 65 || bytes[0] !== 4) return false;
    const key = cryptoOf().createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: bytes.subarray(1, 33).toString("base64url"),
        y: bytes.subarray(33).toString("base64url"),
      },
    });
    return cryptoOf().verify(
      "sha256",
      Buffer.from(text),
      { key, dsaEncoding: "ieee-p1363" },
      decode(signature),
    );
  } catch {
    return false;
  }
};
const verified = (text: string, { keys, projectId }: DoorOptions): Word | undefined => {
  try {
    const parts = text.split(".");
    if (parts.length !== 3 || parts[0] !== "w1") return;
    const payload = decode(parts[1]!);
    const x = keys().keys.find((k) => k.kid === payload[0])?.publicKey;
    if (!x || payload.length <= 5 || decode(x).length !== 32) return;
    const key = cryptoOf().createPublicKey({
      format: "jwk",
      key: { kty: "OKP", crv: "Ed25519", x },
    });
    if (
      !cryptoOf().verify(
        null,
        Buffer.concat([Buffer.from("mate-word-v1|" + projectId + "|"), payload]),
        key,
        decode(parts[2]!),
      )
    )
      return;
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload.subarray(5)));
  } catch {
    return;
  }
};
const string = (v: unknown) => typeof v === "string";
const numberOf = (n: number) => Number.isSafeInteger(n) && n >= 0;
const validOwner = (o: Owner) =>
  o === null || (!!o && string(o.userId) && !!o.userId && (o.since === null || string(o.since)));
const validBrowser = (b: Browser) =>
  !!b && string(b.standing) && (b.key === undefined || string(b.key));
const validReasons = (reasons: Reason[], number: number, since: number | null) =>
  Array.isArray(reasons) &&
  reasons.length <= 200 &&
  reasons.every(
    (r, i) =>
      r &&
      numberOf(r.number) &&
      r.number <= number &&
      r.number > (reasons[i - 1]?.number ?? since ?? 0) &&
      string(r.kind) &&
      string(r.at) &&
      (r.undecided === undefined || typeof r.undecided === "boolean") &&
      (r.visitsMore === undefined || typeof r.visitsMore === "boolean") &&
      (r.visits === undefined ||
        (Array.isArray(r.visits) &&
          r.visits.every(
            (v) =>
              v &&
              string(v.id) &&
              v.id &&
              (v.address === null || string(v.address)) &&
              (v.newest === undefined || numberOf(v.newest)) &&
              string(v.began) &&
              string(v.seen) &&
              (v.key == null || string(v.key)),
          ))),
  );
const kinds = new Set([
  "mate_entered",
  "mate_knocked",
  "mate_unwatched",
  "mate_variables_changed",
  "mate_deployed",
  "operator_entry",
  "mate_changing",
  "browser",
]);
const validRecord = (r: Kept) =>
  typeof r.inForce === "boolean" &&
  typeof r.more === "boolean" &&
  validOwner(r.owner) &&
  numberOf(r.number) &&
  (r.since === null ? !r.inForce : numberOf(r.since)) &&
  validReasons(r.reasons, r.number, null) &&
  [r.trusted, r.visits, r.devices].every((list) => Array.isArray(list) && list.every(string)) &&
  Array.isArray(r.mine) &&
  r.mine.every(
    ([visit, address, number]) => string(visit) && string(address) && numberOf(number),
  ) &&
  Array.isArray(r.addresses) &&
  r.addresses.every(
    (a) => string(a.address) && Number.isFinite(a.from) && Number.isFinite(a.to) && a.from <= a.to,
  ) &&
  (r.settled === undefined || Number.isFinite(r.settled)) &&
  Number.isFinite(r.started) &&
  numberOf(r.days) &&
  r.byKind &&
  typeof r.byKind === "object" &&
  !Array.isArray(r.byKind) &&
  Object.entries(r.byKind).every(([k, n]) => (k === "other" || kinds.has(k)) && numberOf(n));

const trust = (record: Kept, { owner, browsers, inForce }: Word) => {
  if (!owner) return [];
  const anchor =
    !record.inForce && (inForce || record.since === null || record.owner?.userId !== owner.userId);
  const trusted = new Set<string>();
  for (const { standing, key } of browsers)
    if (key && (anchor ? standing === "known" : record.trusted.includes(key))) trusted.add(key);
  let added = true;
  while (added) {
    added = false;
    for (const { standing, key, number, yesKey, yesSignature } of browsers) {
      if (
        standing !== "known" ||
        !key ||
        !number ||
        !yesKey ||
        !yesSignature ||
        trusted.has(key) ||
        !trusted.has(yesKey)
      )
        continue;
      if (
        signedBy(
          yesKey,
          ["mate-browser-yes-v1", owner.userId, yesKey, key, number].join("|"),
          yesSignature,
        )
      ) {
        trusted.add(key);
        added = true;
      }
    }
  }
  return [...trusted];
};

export const canonical = (address: string) => {
  const net = process.getBuiltinModule("node:net");
  if (net.isIPv4(address)) return address;
  if (net.isIPv6(address))
    return new net.SocketAddress({ family: "ipv6", address }).address.replace(
      /^::ffff:(?=\d+\.)/,
      "",
    );
  return "";
};
const ofVisit = (id: string, visit: string) => id.startsWith(visit + ":");
const day = 86400000;
const PROOF_MS = 2000;
const KEEP_HELD_MS = 5 * 60_000;
/** An address this computer has again after a night or an update was nobody else's between. */
const AWAY_MS = 12 * 3_600_000;
/** It connects the moment its network is there, before the connector noticed the address. */
const NOTICED_MS = 10_000;
/** How many times a word is asked again while the Mate doesn't answer an address this computer has. */
const PROOF_TRIES = 5;
const KNOCK_LOOK_MS = 10_000;
const NOT_CHECKED_LOOK_MS = 60_000;
const GUARD_COMES_MS = 5_000;
/** As long as a begin waits to hear who came in. */
const UNGUARDED_MS = 20_000;
/** As long as what runs waits for HQ to say whether a visit is his other computer's. */
const DEVICE_SAID_MS = 60_000;
const DEVICE_LOOK_MS = 2_000;
const readFile = (file: string) => {
  try {
    return process.getBuiltinModule("node:fs").readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
};
const writeFile = (file: string, text: string) => {
  const fs = process.getBuiltinModule("node:fs");
  fs.writeFileSync(file + ".new", text, { mode: 0o600, flush: true });
  fs.renameSync(file + ".new", file);
};
/** What a person is asked about: a visit that only went on is the same one. */
const named = (reasons: readonly Reason[]) =>
  fixed(reasons.map(({ number, kind, undecided }) => [number, kind, undecided === true]));
const later = "Somebody else came in meanwhile.";
const away = "We can't ask who came in. Trying again.";

export const makeDoor = (root: string, options: DoorOptions) => {
  const {
    now = Date.now,
    read = readFile,
    put = writeFile,
    computer,
    mate,
    projectId,
    computerId,
  } = options;
  const file = process.getBuiltinModule("node:path").join(root, "door.json");
  const fresh = (): Kept => ({
    since: null,
    number: 0,
    owner: null,
    inForce: false,
    trusted: [],
    visits: [],
    devices: [],
    mine: [],
    addresses: [],
    reasons: [],
    more: false,
    started: now(),
    days: 0,
    byKind: {},
  });
  let record = fresh();
  let unreadable = false;
  try {
    const text = read(file);
    if (text !== undefined) {
      let saved = JSON.parse(text) as Kept;
      // From the release that only counted, by a wider rule than today's.
      if (saved.devices === undefined)
        saved = { ...saved, devices: [], started: now(), days: 0, byKind: {} };
      if (validRecord(saved)) record = saved;
      else unreadable = true;
    }
  } catch {
    unreadable = true;
  }
  // HQ gave no Mate the number 0, so its word names everything.
  if (unreadable) record = { ...record, inForce: true, since: 0 };
  const lastProof = () =>
    record.addresses.length ? Math.max(...record.addresses.map(({ to }) => to)) : undefined;
  // A record from before this was kept: with nothing open, its last proof was settled too.
  if (record.settled === undefined && record.since !== null && !record.reasons.length)
    record = { ...record, settled: lastProof() };
  let onDisk = record.inForce;
  let problem: string | undefined;
  let taking = false;
  let disabled = false;
  let needed = true;
  let heard = 0;
  let grace = 0;
  /** What *Keep it open* doesn't pass over: a word asked from here on, since the Mate may have another owner by then. */
  let mustHear = heard;
  let hears = true;
  /** Follows the watcher for this computer and hands its closings on; without it an entry would go unheard. */
  let guard: object | undefined;
  let unguarded = now();
  let delay = 0,
    retry = 0;
  let pending:
    | {
        random: string;
        since: number | null;
        heard: number;
        until: number;
        proved: number | undefined;
      }
    | undefined;
  let current: Challenge | undefined;
  let proofs = 0;
  const waiting = new Set<() => void>();
  const keepsOpen = () => !hears && options.keepOpen?.() === true;
  const open = () =>
    !unreadable &&
    (!record.inForce ||
      (!record.reasons.length &&
        (keepsOpen() || (!!guard && !needed && !problem && !disabled && !proofs))));
  const unheard = () => !guard && !keepsOpen();
  const judging = () =>
    !!guard &&
    !problem &&
    !disabled &&
    !unreadable &&
    !record.reasons.length &&
    (needed ? now() < grace : proofs > 0);
  const decided = () => open() || disabled || (record.reasons.length > 0 && !needed);
  const notify = () => {
    options.changed?.();
    if (decided()) for (const done of waiting) done();
  };
  const ready = (ms: number) =>
    new Promise<boolean>((resolve) => {
      if (decided()) return resolve(open());
      const done = () => {
        clearTimeout(timer);
        waiting.delete(done);
        resolve(open());
      };
      const timer = setTimeout(done, ms);
      waiting.add(done);
    });
  const save = (next: Kept) => {
    if (unreadable) return false;
    try {
      put(file, JSON.stringify(next));
      if (next.inForce && !onDisk) options.unsaved?.(false);
      onDisk = next.inForce;
    } catch (error) {
      if (next.inForce) {
        // The next start would only count again.
        if (!onDisk) options.unsaved?.(true);
        problem =
          (error as NodeJS.ErrnoException)?.code === "ENOSPC"
            ? "This " + computer + " is full."
            : "This " + computer + " couldn't save who came in.";
        needed = true;
        current = undefined;
        return false;
      }
    }
    record = next;
    return true;
  };
  /** Visits of his other computers, told from those he let in: *Ask again* takes back only these. */
  const ofDevices = new Set<string>();
  /** The visits HQ could not name in its last word: one it can't name twice is a stranger's. */
  let unsaid: string | undefined;
  /** Words in a row that came while the Mate did not answer an address this computer has. */
  let unproved = 0;
  const active = new Map<string, number>();
  let keptHeld = 0;
  const keepHeld = () => {
    if (unreadable) return;
    try {
      put(file, JSON.stringify(record));
    } catch {
      // The visits of an address not kept ask the person after a restart.
    }
  };
  const held = {
    up: (address: string, at: number) => {
      const key = canonical(address);
      if (key && Number.isFinite(at)) active.set(key, at);
    },
    gone: (address: string, _at: number) => {
      active.delete(canonical(address));
    },
    seen: (address: string, at: number) => {
      const key = canonical(address);
      if (!key || !Number.isFinite(at)) return;
      const since = active.get(key) ?? at;
      if (at < since) return;
      const before = record.addresses.findLast(
        (a) => a.address === key && a.from <= since && a.to >= since - AWAY_MS,
      );
      const from = before?.from ?? since;
      active.set(key, from);
      const cutoff = at - 30 * day;
      const addresses = record.addresses
        .filter((a) => a.to >= cutoff)
        .map(({ address, from, to }) => ({ address, from: Math.max(from, cutoff), to }));
      const start = Math.max(cutoff, from);
      const prior = addresses.find((a) => a.address === key && a.from === start);
      if (prior) prior.to = Math.max(at, prior.to);
      else addresses.push({ address: key, from: start, to: at });
      record = { ...record, addresses };
      if (prior && now() - keptHeld < KEEP_HELD_MS) return;
      keptHeld = now();
      keepHeld();
    },
    keep: keepHeld,
  };
  /** Since when a visit counts: what it connected up to the last settling word asks no more. */
  const counts = ({ began, seen }: Visit) => {
    const [from, to] = [Date.parse(began), Date.parse(seen)];
    return record.settled !== undefined && record.settled <= to
      ? Math.max(from, record.settled)
      : from;
  };
  const heldAt = (key: string, at: number) => (active.get(key) ?? Infinity) - NOTICED_MS <= at;
  const own = (visit: Visit, live: ReadonlySet<string>) => {
    const key = canonical(visit.address ?? "");
    const since = counts(visit);
    const seen = Date.parse(visit.seen);
    return (
      !!key &&
      since <= seen &&
      (record.addresses.some(
        ({ address, from, to }) =>
          key === address && from - NOTICED_MS <= since && to >= seen + PROOF_MS,
      ) ||
        (live.has(key) && heldAt(key, since)))
    );
  };
  /** A question asked from the address after the visit was told, and answered, came from whoever held it at the visit. */
  const answers = async (key: string, began: number) => {
    if (!key) return false;
    if (key === canonical(options.ownWay?.() ?? "") && heldAt(key, began)) return true;
    if (!options.prove) return false;
    const late = Promise.withResolvers<undefined>();
    const timer = setTimeout(late.resolve, PROOF_MS);
    try {
      const at = await Promise.race([options.prove(key), late.promise]);
      if (at === undefined) return undefined;
      // Joins it with the time before a restart, which the first proof after it alone knows.
      held.seen(key, at);
      if (!heldAt(key, began)) return false;
      held.seen(key, Math.max(at, began));
      return true;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };
  const isMine = ({ id, address, newest }: Visit) =>
    newest !== undefined &&
    record.mine.some(
      ([visit, from, number]) =>
        ofVisit(id, visit) && from === canonical(address ?? "") && number >= newest,
    );
  const ofDevice = (reason: Reason, { key }: Visit) =>
    reason.way === "ssh" && !!key && record.devices.includes(key);
  const passes = (reason: Reason, visit: Visit, live: ReadonlySet<string>) =>
    (reason.way === "ssh" && (record.visits.includes(visit.id) || isMine(visit))) ||
    ofDevice(reason, visit) ||
    own(visit, live);
  /** HQ names no device of a visit that connected again while it looked. */
  const unnamed = ({ kind, way, visits, visitsMore }: Reason) =>
    kind === "mate_entered" &&
    way === "ssh" &&
    !visitsMore &&
    !!visits?.length &&
    visits.every(({ key }) => key == null);
  const liveOnes = async (reasons: Reason[]) => {
    const asked = new Map<string, number>();
    for (const reason of reasons)
      for (const visit of reason.kind === "mate_entered" ? (reason.visits ?? []) : []) {
        const key = canonical(visit.address ?? "");
        if (key && !passes(reason, visit, new Set()))
          asked.set(key, Math.max(counts(visit), asked.get(key) ?? 0));
      }
    const live = new Set<string>();
    let silent = false;
    await Promise.all(
      [...asked].map(async ([key, began]) => {
        const ours = await answers(key, began);
        if (ours) live.add(key);
        else if (ours === undefined && options.has?.(key)) silent = true;
      }),
    );
    return { live, silent };
  };
  /** Only a clear sign of somebody else asks; the rest is told on the page of who came in. */
  const asks = (reason: Reason, live: ReadonlySet<string>, owner: Owner) => {
    const { kind, by, visits } = reason;
    if (options.keepOpen?.()) return false;
    switch (kind) {
      case "operator_entry":
      case "mate_unwatched":
      case "browser":
        return false;
      case "mate_variables_changed":
      case "mate_deployed":
      case "mate_changing":
        return by?.kind === "person" && !!by.userId && by.userId !== owner?.userId;
      case "mate_knocked":
        return reason.undecided === true;
      case "mate_entered":
        return (
          reason.visitsMore === true ||
          !visits?.length ||
          !visits.every((visit) => passes(reason, visit, live))
        );
      default:
        return true;
    }
  };
  const requireWord = (until = 0, mustBeHeard = false) => {
    grace = needed ? Math.min(grace, until) : until;
    needed = true;
    heard++;
    if (mustBeHeard) {
      hears = true;
      mustHear = heard;
    }
    retry = delay = 0;
    current = undefined;
    save(record);
    notify();
  };
  const closing = async (event: DoorClosing) => {
    const start = now();
    if (event.way === "ssh") {
      if (
        record.inForce &&
        event.visit &&
        [...record.visits, ...ofDevices].some((id) => ofVisit(id, event.visit!))
      )
        return;
      const key = canonical(event.address ?? "");
      const at = typeof event.at === "number" ? event.at : Date.parse(event.at);
      proofs++;
      options.changed?.();
      const ours = await answers(key, at);
      proofs--;
      if (ours) {
        const mine = record.mine.filter(([visit]) => visit !== event.visit);
        if (event.visit) mine.push([event.visit, key, event.number]);
        record = { ...record, mine: mine.slice(-200) };
        keepHeld();
        return notify();
      }
    }
    const known = event.way === "ssh" && record.inForce && record.devices.length > 0;
    requireWord(Math.max(event.computer ? start + 12000 : 0, known ? start + DEVICE_SAID_MS : 0));
  };
  /** Whoever hands the closings on, from now until it is ended. Coming and going are closings too. */
  const guarded = () => {
    const mine = {};
    guard = mine;
    requireWord();
    return () => {
      if (guard !== mine) return;
      guard = undefined;
      unguarded = now();
      requireWord();
      setTimeout(notify, UNGUARDED_MS).unref();
    };
  };
  const wants = () =>
    !disabled &&
    !taking &&
    // Whoever comes to guard it needs a word asked after that.
    (!!guard || !record.inForce || now() - unguarded >= GUARD_COMES_MS) &&
    (needed || record.reasons.some((r) => r.kind === "mate_knocked")) &&
    now() >= retry &&
    (!pending || now() >= pending.until);
  const question = () => {
    if (!wants()) return;
    const { since } = record;
    pending = { random: random(), since, heard, until: now() + 120000, proved: lastProof() };
    return since === null ? { random: pending.random } : { random: pending.random, since };
  };
  const failed = (code: string) => {
    const unanswered = pending !== undefined;
    if (!pending || pending.heard === heard) {
      delay = Math.min(60_000, delay ? delay * 2 : 1000);
      retry = now() + delay;
    }
    pending = undefined;
    // What the computer itself found wrong with the word says more.
    if (record.inForce && needed && !judging() && (unanswered || !problem))
      problem =
        code === "change_running" ? "A change at Zerops is still running. Trying again." : away;
    notify();
  };
  const settle = (next: Kept, device = false) => {
    delete next.wanted;
    const visits = device ? ofDevices : new Set(next.visits);
    for (const reason of next.reasons)
      if (reason.kind === "mate_entered" && reason.way === "ssh")
        for (const { id } of reason.visits ?? []) {
          visits.delete(id);
          visits.add(id);
        }
    if (!device) next.visits = [...visits].slice(-200);
    next.since = next.number;
    next.reasons = [];
  };
  const word = async (text: string) => {
    const q = pending;
    if (!q || now() >= q.until || q.since !== record.since)
      return "This computer didn't ask for that answer.";
    const body = verified(text, options);
    if (!body || body.projectId !== projectId || body.random !== q.random || body.since !== q.since)
      return "HQ's answer doesn't match this question.";
    if (body.gone === true) {
      pending = undefined;
      disabled = needed = hears = true;
      current = undefined;
      notify();
      return "gone";
    }
    if (
      typeof body.inForce !== "boolean" ||
      !validOwner(body.owner) ||
      !numberOf(body.number) ||
      (!body.unknown && body.number < (body.since ?? 0)) ||
      ![body.more, body.unknown, body.gone].every(
        (flag) => flag === undefined || typeof flag === "boolean",
      ) ||
      !Array.isArray(body.browsers) ||
      !body.browsers.every(validBrowser) ||
      !validReasons(body.reasons, body.number, body.unknown ? null : body.since)
    )
      return "HQ's answer is incomplete.";
    pending = undefined;
    const previous = record.owner,
      owner = body.owner;
    if (
      record.inForce &&
      !unreadable &&
      (previous?.userId !== owner?.userId ||
        (previous?.since && owner?.since && previous.since !== owner.since))
    ) {
      disabled = needed = hears = true;
      current = undefined;
      notify();
      return "owner";
    }
    if (!body.inForce && unreadable) record = fresh();
    if (!body.inForce && record.inForce) {
      needed = true;
      current = undefined;
      retry = now() + NOT_CHECKED_LOOK_MS;
      problem = "HQ no longer checks who came in.";
      notify();
      return problem;
    }
    const first = body.inForce && !record.inForce;
    // Nobody was asked about the visits counted until now.
    if (first) record = { ...record, visits: [] };
    taking = true;
    const { live, silent } = await liveOnes(body.reasons);
    taking = false;
    if (disabled) return;
    // Its own address, and a Mate too busy to say so, as after its restart: that is nobody else yet.
    if (silent && ++unproved < PROOF_TRIES) {
      retry = now() + DEVICE_LOOK_MS;
      return notify();
    }
    unproved = 0;
    const trusted = trust(record, body);
    const reasons = body.reasons
      .filter((r) => asks(r, live, owner))
      .map((reason) =>
        reason.visits && !reason.visitsMore
          ? {
              ...reason,
              visits: reason.visits.filter((visit) => !passes(reason, visit, live)),
            }
          : reason,
      );
    const latest =
      judging() && record.devices.length > 0 && reasons.length > 0 && reasons.every(unnamed)
        ? fixed(reasons.flatMap(({ visits }) => visits!.map(({ id, newest }) => [id, newest])))
        : undefined;
    if (latest !== undefined && latest !== unsaid) {
      unsaid = latest;
      retry = now() + DEVICE_LOOK_MS;
      return notify();
    }
    unsaid = undefined;
    // Like a visit he said yes to: what more it connects is no closing.
    for (const reason of body.reasons)
      for (const visit of reason.visits ?? []) if (ofDevice(reason, visit)) ofDevices.add(visit.id);
    const next = {
      ...record,
      owner,
      trusted,
      number: body.number,
      inForce: body.inForce,
      more: body.more === true,
      reasons,
    };
    if (!body.inForce) {
      const byKind = { ...record.byKind };
      for (const reason of reasons) {
        const kind = kinds.has(reason.kind) ? reason.kind : "other";
        byKind[kind] = (byKind[kind] ?? 0) + 1;
      }
      next.byKind = byKind;
      next.days = Math.max(next.days, 1 + Math.floor((now() - next.started) / day));
    }
    if (!body.inForce || !reasons.length) {
      settle(next);
      next.settled = q.proved ?? record.settled;
    }
    unreadable = false;
    if (!save(next)) {
      if (first) record = next;
      notify();
      return problem;
    }
    needed = q.heard !== heard || (record.more && !record.reasons.length);
    if (q.heard >= mustHear) hears = false;
    if (!needed || record.more) grace = 0;
    if (current && named(current.reasons as readonly Reason[]) !== named(record.reasons))
      current = undefined;
    problem = undefined;
    delay = 0;
    retry = record.reasons.length > 0 ? now() + KNOCK_LOOK_MS : 0;
    notify();
  };
  /** The one computer of theirs it could have been: all that asks came over SSH with one VPN key. */
  const deviceAsked = () => {
    const keys = new Set(
      record.reasons.flatMap(({ kind, way, visits, visitsMore }) =>
        kind === "mate_entered" && way === "ssh" && !visitsMore && visits?.length
          ? visits.map(({ key }) => key)
          : [undefined],
      ),
    );
    const [only] = keys;
    return keys.size === 1 && only ? only : undefined;
  };
  const challenge = (): Challenge | undefined => {
    const stopped = options.stopped() ?? null;
    // Kept open, it waits for no word: then a Stop is lifted without one too.
    if (
      (!open() && (needed || disabled || problem || proofs || unheard())) ||
      !record.inForce ||
      (!record.reasons.length && stopped === null)
    )
      return;
    const rights = options.rights(),
      end = options.end(),
      device = stopped === null ? deviceAsked() : undefined;
    if (
      !current ||
      current.device !== device ||
      current.stopped !== stopped ||
      fixed(rights) !== fixed(current.rights) ||
      fixed(end) !== fixed(current.end)
    )
      current = structuredClone({
        random: random(),
        numbers: record.reasons.map((r) => r.number),
        reasons: record.reasons,
        stopped,
        rights,
        end,
        ...(device === undefined ? {} : { device }),
      });
    return structuredClone(current);
  };
  const yes = (press: Press) => {
    const { random } = press;
    const unasked = open() && needed;
    if (!current || random !== current.random || (!open() && (needed || disabled || proofs)))
      return later;
    if (challenge()?.random !== random)
      return "What " + mate + " may do there changed. Reload and press again.";
    const next = { ...record };
    const here = "here" in press && press.here === true;
    const { stopped } = current;
    const device = press.device === true ? current.device : undefined;
    if (press.device === true && device === undefined) return later;
    if (!here && stopped !== null && options.stoppedHere())
      return "It was stopped at that " + computer + ". Press it there.";
    if (
      !here &&
      (!("key" in press) ||
        !record.trusted.includes(press.key) ||
        !signedBy(
          press.key,
          computerDoorYesText(projectId, computerId, current, device),
          press.signature,
        ))
    )
      return "That " + computer + " doesn't know this browser. Press it there.";
    if (device !== undefined) next.devices = [...record.devices, device].slice(-50);
    settle(next, device !== undefined);
    if (!save(next)) {
      retry = 0;
      notify();
      return problem;
    }
    current = undefined;
    if (!unasked) {
      pending = undefined;
      retry = 0;
      needed = record.more;
    }
    const refused = stopped === null ? undefined : options.goOn(stopped);
    notify();
    return refused;
  };
  const why = () => {
    if (open()) return;
    const reasons = structuredClone(record.reasons);
    if (unreadable || problem || disabled)
      return {
        state: "cannot" as const,
        words: unreadable
          ? "This " + computer + " couldn't read who came in."
          : (problem ?? "Update " + mate + "."),
        reasons,
      };
    if (judging()) return { state: "judging" as const, words: "Checking who came in.", reasons };
    if (unheard() && now() - unguarded >= UNGUARDED_MS)
      return { state: "cannot" as const, words: away, reasons };
    if (needed || unheard())
      return { state: "asking" as const, words: "Asking HQ who came in.", reasons };
    return { state: "closed" as const, words: mate + " can't use this " + computer + ".", reasons };
  };
  const cuts = () => !open() && !judging();
  const counted = () => ({ days: record.days, byKind: { ...record.byKind } });
  return {
    open,
    ready,
    held,
    closing,
    wants,
    question,
    word,
    failed,
    challenge,
    yes,
    why,
    sight: () => {
      disabled = false;
      pending = undefined;
      requireWord(0, true);
    },
    guarded,
    cannotAsk: () => {
      disabled = true;
      needed = true;
      pending = current = undefined;
      notify();
    },
    cuts,
    /** Work was refused, so the chat it came from shows the question. */
    want: () => {
      if (open() || record.wanted) return;
      record = { ...record, wanted: true };
      keepHeld();
      notify();
    },
    counted,
    /** False where the disk could not keep it: a restart would know them again. */
    forgetDevices: () => {
      const next = { ...record, devices: [] };
      ofDevices.clear();
      const kept = save(next);
      record = next;
      notify();
      return kept;
    },
    here: (): DoorHere => ({
      inForce: record.inForce,
      waits: record.inForce && !options.keepOpen?.(),
      cuts: cuts(),
      closedFor: record.inForce && !needed ? record.reasons.map((r) => r.number) : [],
      ...(record.inForce ? {} : { counted: counted() }),
      ...(pending && now() < pending.until
        ? {
            asks: {
              random: pending.random,
              ...(pending.since === null ? {} : { since: pending.since }),
            },
          }
        : {}),
    }),
    said: (): ZeropsComputerDoor => {
      const reason = why();
      return {
        state: reason?.state ?? "open",
        words: reason?.words,
        reasons: reason?.reasons ?? [],
        asked: challenge(),
        knows: [...record.trusted],
        ...(record.wanted && reason?.state === "closed" ? { wanted: true as const } : {}),
        ...(options.keepOpen?.() ? { keptOpen: true } : {}),
        ...(record.devices.length ? { devices: record.devices.length } : {}),
        inForce: record.inForce,
      };
    },
  };
};
export type Door = ReturnType<typeof makeDoor>;
