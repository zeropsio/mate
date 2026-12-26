#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off -- Host tooling: opens the built web in a real Chromium.
/**
 * Counts what each page asks and draws when it opens: the built app (`apps/web/dist`) in the test
 * browser, with HQ, Zerops and a Mate standing in from `opening-count/recording.json`, in a made-up
 * organisation once and ten times as large, under each order of `opening-count/order.ts`. Counts,
 * never times: how long an opening takes is told by production's own clock. `openings-ledger.json`
 * holds the ceilings; an opening above one, or a question the recording cannot answer, is red.
 * Nothing leaves the machine.
 *
 *   node scripts/opening-count.ts [--build] [--write] [<opening> …]
 *
 * `--build` builds the web first, with the variables it is given.
 * `--write` renews the ledger, whose growth `check-openings-ledger.ts` refuses without a decision.
 * `OPENING_SHOT=<path>` keeps a picture of each organisation size and order, for one opening at a time.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import { type DevTools, distFile, testBrowserOf, withBrowser } from "./kit-render.ts";
import {
  above,
  ceilingOf,
  counted,
  type Counts,
  highest,
  openingsLedger,
  readOpeningsLedger,
  writeOpeningsLedger,
} from "./opening-count/ledger.ts";
import { type Held, nextAnswered, type Order, orders } from "./opening-count/order.ts";
import { type Question, readRecording } from "./opening-count/recording.ts";
import { otherOrganisation, sessionOf, standIns } from "./opening-count/stand-ins.ts";

const web = "https://mate.zerops.io";
/** Where the web keeps the organisation chosen (client-runtime's `ZEROPS_SELECTION_STORAGE_KEY`). */
const selectionKey = "zerops-mate.zerops-selection.v1";
const sizes = [1, 10] as const;
const pagesAtOnce = Math.min(8, NodeOS.availableParallelism());
/** Of the page's clock: an opening is over when its words stand and nothing was asked for this long. */
const quietMs = 1_000;
/**
 * No answer waits on the machine: the page has a clock of its own (`inPage`), which moves only once
 * the page has nothing left to load, run or draw. Answers come one at a time, this far apart on
 * that clock: an opening's searches are then answered inside the half second the web gives them.
 */
const answerMs = 10;
/** Of the page's clock: an opening not over by then keeps asking. */
const budgetMs = 45_000;
/** Of the machine's own: a page not at rest by then hangs. */
const hangMs = 120_000;

const recording = readRecording();
interface Opening {
  readonly path: string;
  /** The element that says its words stand. */
  readonly words: string;
  /** What the person presses once that page is quiet, and the words it opens; the count starts there. */
  readonly press?: { readonly run: string; readonly words: string };
  /** Opened on a phone's screen instead of a computer's. */
  readonly phone?: true;
}
const go = (path: string) =>
  `history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate", { state: history.state }));`;
const openings: Readonly<Record<string, Opening>> = {
  overview: { path: "/", words: '[data-zerops-surface="project-cards"]' },
  "overview on a phone": {
    path: "/",
    words: '[data-zerops-surface="project-cards"]',
    phone: true,
  },
  project: {
    path: `/group/${recording.app}`,
    words: '[data-zerops-surface="project-page"]',
  },
  conversation: { path: `/mate/${recording.mate}`, words: "[data-timeline-row-kind]" },
  "press on a Mate": {
    path: "/",
    words: '[data-zerops-surface="project-cards"]',
    press: {
      run: `document.querySelector('[data-zerops-mate-row="${recording.mate}"] [data-zerops-surface="sidebar-mate"]').click()`,
      words: "[data-timeline-row-kind]",
    },
  },
  "change of organisation": {
    path: "/",
    words: '[data-zerops-surface="project-cards"]',
    press: {
      run: go(`/org/${otherOrganisation}`),
      words: '[data-zerops-surface="project-cards"]',
    },
  },
  git: { path: "/git", words: '[data-zerops-surface="git-overview"]' },
  settings: { path: "/settings/general", words: "[data-settings-row]" },
};

/**
 * Runs in the page before its own code: its clock starts at the recording and moves when
 * `openingClock` says so, and its sockets end here. A wait of no length is no matter of time, so it
 * stays the browser's own.
 */
const inPage = `
if (window === window.top) {
  // A Mac is drawn its own keys and settings, so every machine counts as one.
  Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
  const RealDate = Date;
  const recordedAt = ${Date.parse(recording.$provenance.recordedAt)};
  const loaded = performance.now();
  let now = 0;
  performance.now = () => loaded + now;
  const soon = setTimeout.bind(window), forget = clearTimeout.bind(window), frame = requestAnimationFrame.bind(window);
  const timers = new Map();
  let timerId = 0, soonRuns = 0;
  const runSoon = (id, run) => {
    soonRuns += 1;
    timers.set(id, { at: Infinity, end: () => { soonRuns -= 1; forget(native); } });
    const native = soon(() => { soonRuns -= 1; timers.delete(id); run(); });
  };
  const wait = (run, ms, every) => {
    const id = ++timerId;
    if (ms > 0 || every) timers.set(id, { at: now + Math.max(1, Number(ms) || 0), every, run });
    else runSoon(id, run);
    return id;
  };
  globalThis.setTimeout = (run, ms, ...args) => wait(() => run(...args), ms);
  globalThis.setInterval = (run, ms, ...args) => wait(() => run(...args), ms, Math.max(1, Number(ms) || 0));
  globalThis.clearTimeout = globalThis.clearInterval = (id) => {
    timers.get(id)?.end?.();
    timers.delete(id);
  };
  globalThis.requestAnimationFrame = (draw) => wait(() => draw(performance.now()), 16);
  globalThis.cancelAnimationFrame = globalThis.clearTimeout;
  AbortSignal.timeout = (ms) => {
    const ended = new AbortController();
    setTimeout(() => ended.abort(new DOMException("signal timed out", "TimeoutError")), ms);
    return ended.signal;
  };
  globalThis.openingClock = {
    /** Resolves once the page has run what waited and drawn it. */
    rested: async () => {
      do {
        await new Promise((drawn) => frame(() => soon(drawn)));
        await new Promise((drawn) => frame(() => soon(drawn)));
      } while (soonRuns > 0);
    },
    /** Moves the clock to its next timer, by no more than the given most: by how much, and whether it ran one. */
    move: (most) => {
      const next = [...timers].toSorted(([, one], [, other]) => one.at - other.at)[0];
      const from = now;
      let ran = false;
      now = Math.min(now + most, Math.max(now, next?.[1].at ?? Infinity));
      if (next !== undefined && next[1].at <= now) {
        ran = true;
        const [id, timer] = next;
        if (timer.every) { timer.at += timer.every; soon(timer.run); }
        else { timers.delete(id); soon(timer.run); }
      }
      return { by: now - from, ran };
    },
  };
  globalThis.Date = new Proxy(RealDate, {
    construct: (Real, args, target) =>
      Reflect.construct(Real, args.length === 0 ? [recordedAt + now] : args, target),
    apply: (Real) => new Real(recordedAt + now).toString(),
    get: (Real, key) => key === "now" ? () => recordedAt + now : Reflect.get(Real, key),
  });
  localStorage.setItem(${JSON.stringify(`${selectionKey}:${recording.person}`)}, ${JSON.stringify(JSON.stringify({ userId: recording.person, clientUserId: "Openingsff000000000002", clientId: recording.organisation }))});
  // Code fetched ahead for the next press waits for an idle moment, which never comes here.
  globalThis.requestIdleCallback = () => 0;
  const say = globalThis.openingSocket;
  const sockets = [];
  globalThis.openingHeard = (index, event, data) => {
    const socket = sockets[index];
    if (event === "open") socket.readyState = 1;
    const said = event === "message" ? new MessageEvent("message", { data }) : new Event(event);
    socket["on" + event]?.(said);
    socket.dispatchEvent(said);
  };
  globalThis.WebSocket = class WebSocket extends EventTarget {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
    readyState = 0; bufferedAmount = 0; extensions = ""; protocol = ""; binaryType = "blob";
    onopen = null; onmessage = null; onclose = null; onerror = null;
    constructor(url, protocols = []) {
      super();
      this.url = String(url);
      this.protocol = [protocols].flat()[0] ?? "";
      this.index = sockets.push(this) - 1;
      say(JSON.stringify([this.index, "open", this.url, [protocols].flat()[1]]));
    }
    send(data) {
      say(JSON.stringify([this.index, "send", typeof data === "string" ? data : new TextDecoder().decode(data)]));
    }
    close(code = 1000, reason = "") {
      if (this.readyState >= 2) return;
      this.readyState = 3;
      const said = new CloseEvent("close", { code, reason, wasClean: true });
      queueMicrotask(() => { this.onclose?.(said); this.dispatchEvent(said); });
    }
  };
}
`;
/** The page of Zerops's sign-in that hands the web its session. */
const bridge = (session: unknown) => `<!doctype html><script>
addEventListener("message", ({ ports: [port] }) => {
  if (!port) return;
  const session = ${JSON.stringify(session)};
  port.onmessage = ({ data }) =>
    port.postMessage({ id: data.id, type: data.type === "ping" ? "pong" : "session", session });
  port.postMessage({ type: "session", session });
});
</script>`;
const picture = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const parties = (host: string): Question["to"] | null =>
  host === "mate-hq.zerops.io"
    ? "hq"
    : host === "api.app-prg1.zerops.io"
      ? "zerops"
      : host.endsWith(".zerops.app")
        ? "mate"
        : null;
const parsed = (text: string | undefined): any => {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
};

export interface Opened {
  readonly counts: Counts;
  readonly questions: readonly string[];
  readonly told: readonly Record<string, unknown>[];
  readonly problems: readonly string[];
}

/** One opening in a browser context of its own, as on a computer that never opened Mate. */
async function open(
  devTools: DevTools,
  opening: Opening,
  size: number,
  order: Order,
): Promise<Opened> {
  const stand = standIns(recording, size);
  const { browserContextId } = await devTools.send<{ browserContextId: string }>(
    "Target.createBrowserContext",
  );
  const { targetId } = await devTools.send<{ targetId: string }>("Target.createTarget", {
    url: "about:blank",
    browserContextId,
    width: 1440,
    height: 900,
  });
  const { sessionId: page } = await devTools.send<{ sessionId: string }>("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  let over = false;
  /** The page's clock, and when it last asked. */
  let clock = 0;
  let last = 0;
  /** What the page loads now, and how many of its questions are on their way to be held or heard. */
  const loading = new Set<string>();
  /** Requests the page's own word comes too late for: they were held, or have ended. */
  const met = new Set<string>();
  let onTheWay = 0;
  /** Counts everything the page starts, so a rest during which it started nothing is one. */
  let started = 0;
  let questions: Array<{ readonly to: "hq" | "zerops" | "mate" | "files"; readonly what: string }> =
    [];
  /** What the page told HQ of its opening. */
  let told: Array<Record<string, unknown>> = [];
  const problems = new Set<string>();
  let held: Array<Held & { readonly answer: () => void }> = [];
  const turnOf = async (to: Question["to"], what: string, said: unknown) => {
    const asked = `${to} ${what}`;
    onTheWay -= 1;
    await new Promise<void>((answer) => {
      held.push({ asked, said: JSON.stringify(said) ?? "", rest: rests, answer });
    });
    onTheWay += 1;
  };
  /** Runs one question of the page to its answer; it is on its way whenever it waits for no turn. */
  const underWay = async (question: Promise<unknown>) => {
    onTheWay += 1;
    started += 1;
    await question.finally(() => (onTheWay -= 1));
  };
  let rests = 0;
  /** Answers the one that comes next; false when none waits. */
  const answerNext = () => {
    const next = nextAnswered(held, order);
    if (next === undefined) return false;
    held = held.filter((one) => one !== next);
    next.answer();
    return true;
  };
  const ask = (to: "hq" | "zerops" | "mate" | "files", what: string) => {
    last = clock;
    questions.push({ to, what });
  };
  /** What the page is sent after its opening is over is of no interest, a closed page included. */
  const send = <T>(method: string, params: Record<string, unknown>, session = page) =>
    // The opening's own budget ends a wait: a busy machine may take long to answer one question.
    devTools.send<T>(method, params, session, devTools.signal).catch((cause: unknown) => {
      // A question the page gave up on takes no answer any more.
      const givenUp =
        method === "Fetch.fulfillRequest" && /Invalid InterceptionId/u.test(`${cause}`);
      if (!over && !givenUp) problems.add(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    });
  const organisationOf = (bearer: string | undefined) =>
    /session-([\w-]+)/u.exec(bearer ?? "")?.[1] ?? recording.organisation;
  let organisation = recording.organisation;
  const sockets = new Map<number, { readonly to: Question["to"]; readonly url: string }>();
  const hear = (index: number, event: string, data?: unknown) =>
    send("Runtime.evaluate", {
      expression: `openingHeard(${index}, ${JSON.stringify(event)}, ${JSON.stringify(data === undefined ? "" : JSON.stringify(data))})`,
    });
  const answerScopes = async (index: number, scopes: readonly { readonly kind: string }[]) => {
    for (const scope of scopes) ask("hq", `scope ${scope.kind}`);
    for (const scope of scopes) {
      await turnOf("hq", `scope ${scope.kind}`, scope);
      const frames = stand.scope(scope, organisation);
      if (frames === null) problems.add(`HQ's scope ${JSON.stringify(scope)} was never recorded`);
      for (const one of frames ?? []) await hear(index, "message", one);
    }
  };
  const socketSaid = async ([index, event, data, session]: readonly [
    number,
    string,
    string,
    string?,
  ]) => {
    if (event === "open") {
      const { host, searchParams } = new URL(data);
      const to = parties(host);
      if (to === null) return void problems.add(`a socket to ${host}`);
      sockets.set(index, { to, url: data });
      await hear(index, "open");
      if (to === "zerops") await hear(index, "message", { type: "SocketSuccess" });
      if (to === "hq") {
        organisation = organisationOf(session);
        await answerScopes(
          index,
          searchParams.getAll("scope").map((scope) => parsed(scope)),
        );
      }
      return;
    }
    const frame = parsed(data);
    const to = sockets.get(index)?.to;
    if (to === "zerops" && frame?.type === "ping") return hear(index, "message", { type: "pong" });
    if (to === "hq" && frame?.type === "opened") told.push(frame);
    if (to === "hq" && (frame?.type === "subscribe" || frame?.type === "retry")) {
      await answerScopes(
        index,
        (frame.scopes ?? []).map(({ scope }: { readonly scope: unknown }) => scope),
      );
    }
    if (to === "mate" && frame?._tag === "Ping") return hear(index, "message", { _tag: "Pong" });
    if (to === "mate" && frame?._tag === "Request") {
      ask("mate", frame.tag);
      await turnOf("mate", frame.tag, frame.payload);
      const replies = stand.call(frame.tag);
      if (replies === null) problems.add(`a Mate's ${frame.tag} was never recorded`);
      for (const reply of replies ?? [])
        await hear(index, "message", { ...reply, requestId: frame.id });
    }
  };
  const requested = async (session: string, paused: any) => {
    const { request, requestId } = paused;
    const url = new URL(request.url);
    const answer = async (status: number, type: string, body: Buffer | string) => {
      const taken = await send(
        "Fetch.fulfillRequest",
        {
          requestId,
          responseCode: status,
          responseHeaders: Object.entries({
            "access-control-allow-origin": web,
            "access-control-allow-credentials": "true",
            "access-control-allow-headers":
              request.headers["Access-Control-Request-Headers"] ??
              "authorization,content-type,accept,x-hq-session",
            "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,HEAD",
            "content-type": type,
          }).map(([name, value]) => ({ name, value })),
          body: Buffer.from(body).toString("base64"),
        },
        session,
      );
      if (taken === undefined) loading.delete(paused.networkId);
    };
    if (request.method === "OPTIONS") return answer(204, "text/plain", "");
    if (request.url.startsWith(`${web}/`)) {
      // A worker's fetches ahead are no part of an opening.
      if (session === page) ask("files", url.pathname);
      const file = (await distFile(url.pathname)) ?? (await distFile("/index.html"))!;
      return answer(200, file.type, file.body);
    }
    if (url.pathname === "/session-bridge.html")
      return answer(200, "text/html", bridge(sessionOf(recording)));
    const to = parties(url.host);
    if (to === null) {
      ask("files", url.host);
      return answer(200, "image/png", picture);
    }
    const question: Question = {
      to,
      method: request.method,
      path: url.pathname + url.search,
      ask: parsed(request.postData),
    };
    ask(to, `${request.method} ${url.pathname}`);
    if (to === "hq") organisation = organisationOf(request.headers["Authorization"]);
    const said = stand.http(question, organisation);
    met.add(paused.networkId);
    loading.delete(paused.networkId);
    await turnOf(to, `${request.method} ${url.pathname}`, question);
    if (session === page) loading.add(paused.networkId);
    if (said === null) problems.add(`${to} was never recorded for ${JSON.stringify(question)}`);
    return answer(said?.status ?? 404, "application/json", JSON.stringify(said?.body ?? {}));
  };
  const attach = async (session: string, top: boolean) => {
    devTools.observe(session, ({ method, params }) => {
      // The one reader of these events: their fields are Chrome's own, by its protocol.
      const said = params as any;
      if (method === "Fetch.requestPaused") void underWay(requested(session, said));
      else if (method === "Network.requestWillBeSent" && /^https?:/u.test(said.request.url)) {
        started += 1;
        if (!met.has(said.requestId)) loading.add(said.requestId);
      } else if (method === "Network.loadingFinished" || method === "Network.loadingFailed") {
        met.add(said.requestId);
        loading.delete(said.requestId);
      } else if (method === "Runtime.bindingCalled" && said.name === "openingSocket")
        void underWay(socketSaid(JSON.parse(said.payload)));
      else if (method === "Target.attachedToTarget") void attach(said.sessionId, false);
      else if (method === "Runtime.exceptionThrown" && top)
        problems.add(
          (said.exceptionDetails.exception?.description ?? said.exceptionDetails.text).split(
            "\n",
          )[0],
        );
    });
    await send("Runtime.enable", {}, session);
    if (top) {
      await send("Page.enable", {});
      await send("Network.enable", {});
      await send("Emulation.setFocusEmulationEnabled", { enabled: true });
      if (opening.phone) {
        await send("Emulation.setDeviceMetricsOverride", {
          width: 390,
          height: 844,
          deviceScaleFactor: 3,
          mobile: true,
        });
        await send("Emulation.setTouchEmulationEnabled", { enabled: true });
      }
      // The recording's own: a report answers only the days it was asked for.
      await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/Prague" });
      await send("Runtime.addBinding", { name: "openingSocket" });
      await send("Page.addScriptToEvaluateOnNewDocument", { source: inPage });
    }
    await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, session);
    await send(
      "Target.setAutoAttach",
      { autoAttach: true, waitForDebuggerOnStart: true, flatten: true },
      session,
    );
    if (!top) await send("Runtime.runIfWaitingForDebugger", {}, session);
  };
  const evaluate = async <T>(expression: string) =>
    (
      await send<{ result: { value: T } }>("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      })
    )?.result.value;
  /** Resolves once the page loads nothing, runs nothing and draws nothing, whatever the machine. */
  const rest = async (until: number) => {
    for (;;) {
      while (loading.size > 0 || onTheWay > 0) {
        if (performance.now() > until) return false;
        await NodeTimersPromises.setTimeout(2);
      }
      const before = started;
      await evaluate("openingClock.rested()");
      if (before === started && loading.size === 0 && onTheWay === 0) return true;
    }
  };
  const quiet = async () => {
    const until = performance.now() + hangMs;
    const over = clock + budgetMs;
    let answered = (last = clock);
    /** A clock that moved past no timer leaves the page at rest. */
    let atRest = false;
    for (;;) {
      const rested = atRest || (await rest(until));
      if (!atRest) rests += 1;
      const stands =
        (await evaluate<boolean>(`document.querySelector(${JSON.stringify(words)}) !== null`)) ===
        true;
      const done = stands && told.length > 0;
      if (rested && done && held.length === 0 && clock - last >= quietMs) return;
      if (!rested || clock > over || performance.now() > until) {
        problems.add(
          `not over: ${!rested ? `still loading ${[...loading].join(", ")}` : !stands ? "its words never stood" : told.length === 0 ? "it never told HQ its opening" : "it keeps asking"}`,
        );
        return;
      }
      if (held.length > 0 && clock - answered >= answerMs) {
        answerNext();
        answered = last = clock;
        atRest = false;
        continue;
      }
      const most =
        held.length > 0 ? answerMs - (clock - answered) : quietMs - (done ? clock - last : 0);
      const moved = await evaluate<{ by: number; ran: boolean }>(`openingClock.move(${most})`);
      clock += moved?.by ?? 0;
      atRest = moved?.ran === false;
    }
  };
  let words = opening.words;
  try {
    await attach(page, true);
    await send("Page.navigate", { url: web + opening.path });
    await quiet();
    if (opening.press !== undefined) {
      questions = [];
      told = [];
      words = opening.press.words;
      await evaluate(opening.press.run);
      await quiet();
    }
    const elements = (await evaluate<number>("document.querySelectorAll('*').length")) ?? 0;
    if (process.env["OPENING_SHOT"]) {
      const shot = await send<{ data: string }>("Page.captureScreenshot", {});
      if (shot)
        NodeFS.writeFileSync(
          `${process.env["OPENING_SHOT"]}-${size}-${Object.keys(orders).indexOf(order) + 1}.png`,
          Buffer.from(shot.data, "base64"),
        );
    }
    const of = (to: string) => questions.filter((one) => one.to === to).length;
    return {
      counts: {
        hq: of("hq"),
        zerops: of("zerops"),
        mate: of("mate"),
        files: of("files"),
        elements,
      },
      questions: questions.map(({ to, what }) => `${to} ${what}`),
      told,
      problems: [...problems],
    };
  } finally {
    over = true;
    await devTools.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
  }
}

/** Every opening by its name and size, under each order. */
async function count(names: readonly string[]) {
  const asked = sizes.flatMap((size) =>
    names.flatMap((name) =>
      (Object.keys(orders) as Order[]).map((order) => ({ name, size, order })),
    ),
  );
  const opened = new Map<string, Opened>();
  const queue = asked.values();
  await withBrowser(
    await testBrowserOf(
      NodePath.resolve(import.meta.dirname, ".."),
      process.env["MATE_CHROME_BIN"],
    ),
    async (devTools) => {
      await Promise.all(
        Array.from({ length: pagesAtOnce }, async () => {
          for (const { name, size, order } of queue)
            opened.set(
              `${name} ×${size}, ${order}`,
              await open(devTools, openings[name]!, size, order),
            );
        }),
      );
    },
    ["--host-resolver-rules=MAP * ~NOTFOUND", "--window-size=1440,900"],
  );
  return (name: string) =>
    (Object.keys(orders) as Order[]).map((order) => ({
      order,
      ...opened.get(`${name}, ${order}`)!,
    }));
}

const started = performance.now();
const args = process.argv.slice(2);
const writes = args.includes("--write");
const named = args.filter((name) => name !== "--write" && name !== "--build");
const unknown = named.filter((name) => openings[name] === undefined);
if (unknown.length > 0)
  throw new Error(
    `No opening ${unknown.join(", ")}; there are ${Object.keys(openings).join(", ")}`,
  );
const names = named.length > 0 ? named : Object.keys(openings);
const ledger = NodeFS.existsSync(NodePath.join(import.meta.dirname, "..", openingsLedger))
  ? readOpeningsLedger()
  : {};
if (args.includes("--build"))
  for (const [command, given, cwd] of [
    ["vp", ["build"], "apps/web"],
    ["node", ["apps/web/test/testBrowser.ts"], "."],
  ] as const) {
    const { status } = NodeChildProcess.spawnSync(command, given, {
      cwd: NodePath.resolve(import.meta.dirname, "..", cwd),
      stdio: "inherit",
    });
    if (status !== 0) process.exit(status ?? 1);
  }
const openedAs = await count(names);
let red = false;
const written: Record<string, ReturnType<typeof ceilingOf>> = { ...ledger };
for (const name of names.flatMap((one) => sizes.map((size) => `${one} ×${size}`))) {
  const opened = openedAs(name);
  const counts = highest(opened.map((one) => one.counts));
  console.log(`${name}: ${counted.map((what) => `${what} ${counts[what]}`).join(", ")}`);
  for (const { order, problems, told } of opened) {
    if (process.env["OPENING_TOLD"]) console.log(`  ${order}: ${JSON.stringify(told)}`);
    for (const problem of problems) console.error(`  ${order}: ${problem}`);
    if (problems.length > 0) red = true;
  }
  if (writes) {
    written[name] = ceilingOf(counts, ledger[name]);
    continue;
  }
  const ceiling = ledger[name];
  if (ceiling === undefined) {
    red = true;
    console.error(`  ${openingsLedger} does not hold it`);
    continue;
  }
  for (const what of above(counts, ceiling)) {
    red = true;
    const { order, questions } = opened.find((one) => one.counts[what] === counts[what])!;
    console.error(`  ${what} ${counts[what]}, at most ${ceiling[what]} (${order})`);
    const asked = Map.groupBy(
      questions.filter((one) => one.startsWith(`${what} `)),
      (one) => one,
    );
    for (const [one, times] of asked) console.error(`    ${times.length} × ${one}`);
  }
}
if (red)
  console.error(
    "An opening grew, or asked what was never recorded. Ask less, or bring it with what is asked already; docs/internals/testing.md says how a decision lets it grow and how to record again.",
  );
else if (writes) writeOpeningsLedger(written);
console.log(
  `openings count · ${names.length * sizes.length} openings, ${Object.keys(orders).length} orders · ${((performance.now() - started) / 1000).toFixed(1)}s`,
);
process.exit(red ? 1 : 0);
