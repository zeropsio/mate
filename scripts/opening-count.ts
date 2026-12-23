#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off -- Host tooling: opens the built web in a real Chromium.
/**
 * Counts what each page asks and draws when it opens: the built app (`apps/web/dist`) in the test
 * browser, with HQ, Zerops and a Mate standing in from `opening-count/recording.json`, in a made-up
 * organisation once and ten times as large. Counts, never times: how long an opening takes is told
 * by production's own clock. `openings-ledger.json` holds the ceilings; an opening above one, or a
 * question the recording cannot answer, is red. Nothing leaves the machine.
 *
 *   node scripts/opening-count.ts [--write] [<opening> …]
 *
 * `--write` renews the ledger, whose growth `check-openings-ledger.ts` refuses without a decision.
 * `OPENING_SHOT=<path>` keeps a picture of each organisation size, for one opening at a time.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import { type DevTools, distFile, testBrowserOf, withBrowser } from "./kit-render.ts";
import {
  above,
  ceilingOf,
  counted,
  type Counts,
  openingsLedger,
  readOpeningsLedger,
  writeOpeningsLedger,
} from "./opening-count/ledger.ts";
import { type Question, readRecording } from "./opening-count/recording.ts";
import { otherOrganisation, sessionOf, standIns } from "./opening-count/stand-ins.ts";

const web = "https://mate.zerops.io";
/** Where the web keeps the organisation chosen (client-runtime's `ZEROPS_SELECTION_STORAGE_KEY`). */
const selectionKey = "zerops-mate.zerops-selection.v1";
const sizes = [1, 10] as const;
const pagesAtOnce = 4;
/** An opening is over when its words stand and nothing was asked for this long. */
const quietMs = 1_000;
/** A page rests when it draws nothing and asked nothing for this long. */
const restMs = 40;
/**
 * Which answer comes first decides what a page asks next, so answers come one at a time, each once
 * the page rests, in the order they were asked for. Those named here come once no other waits, the
 * first named first: of the orders tried it is the one under which the pages ask the most.
 */
const lateAnswers: readonly RegExp[] = [/^hq scope navigation$/u, /^zerops POST .*\/search$/u];
/** Answered at once: with its ticket in hand a page asks its Mate's descriptor twice. */
const firstAnswer = /^hq POST \/api\/mates\/[^/]+\/ticket$/u;
const budgetMs = 45_000;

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

/** Runs in the page before its own code: its clock stands at the recording and its sockets end here. */
const inPage = `
if (window === window.top) {
  const RealDate = Date;
  const behind = ${Date.parse(recording.$provenance.recordedAt)} - RealDate.now();
  globalThis.Date = new Proxy(RealDate, {
    construct: (Real, args, target) =>
      Reflect.construct(Real, args.length === 0 ? [Real.now() + behind] : args, target),
    apply: (Real) => new Real(Real.now() + behind).toString(),
    get: (Real, key) => key === "now" ? () => Real.now() + behind : Reflect.get(Real, key),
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
  slowed: number,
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
  let last = performance.now();
  let questions: Array<{ readonly to: "hq" | "zerops" | "mate" | "files"; readonly what: string }> =
    [];
  /** What the page told HQ of its opening. */
  let told: Array<Record<string, unknown>> = [];
  const problems = new Set<string>();
  let held: Array<{ readonly late: number; readonly answer: () => void }> = [];
  const turnOf = async (to: Question["to"], what: string) => {
    const asked = `${to} ${what}`;
    if (firstAnswer.test(asked)) return;
    await new Promise<void>((answer) => {
      held.push({ late: lateAnswers.findIndex((one) => one.test(asked)), answer });
    });
  };
  /** Answers the one that comes next; false when none waits. */
  const answerNext = () => {
    const next = held.toSorted((one, other) => one.late - other.late)[0];
    if (next === undefined) return false;
    held = held.filter((one) => one !== next);
    next.answer();
    return true;
  };
  const ask = (to: "hq" | "zerops" | "mate" | "files", what: string) => {
    last = performance.now();
    questions.push({ to, what });
  };
  /** What the page is sent after its opening is over is of no interest, a closed page included. */
  const send = <T>(method: string, params: Record<string, unknown>, session = page) =>
    // The opening's own budget ends a wait: a slowed page may take long to answer one question.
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
      await turnOf("hq", `scope ${scope.kind}`);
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
      await turnOf("mate", frame.tag);
      const replies = stand.call(frame.tag);
      if (replies === null) problems.add(`a Mate's ${frame.tag} was never recorded`);
      for (const reply of replies ?? [])
        await hear(index, "message", { ...reply, requestId: frame.id });
    }
  };
  const requested = async (session: string, paused: any) => {
    const { request, requestId } = paused;
    const url = new URL(request.url);
    const answer = (status: number, type: string, body: Buffer | string) =>
      send(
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
    await turnOf(to, `${request.method} ${url.pathname}`);
    if (said === null) problems.add(`${to} was never recorded for ${JSON.stringify(question)}`);
    return answer(said?.status ?? 404, "application/json", JSON.stringify(said?.body ?? {}));
  };
  const attach = async (session: string, top: boolean) => {
    devTools.observe(session, ({ method, params }) => {
      // The one reader of these events: their fields are Chrome's own, by its protocol.
      const said = params as any;
      if (method === "Fetch.requestPaused") void requested(session, said);
      else if (method === "Runtime.bindingCalled" && said.name === "openingSocket")
        void socketSaid(JSON.parse(said.payload));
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
      await send("Emulation.setCPUThrottlingRate", { rate: slowed });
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
    (await send<{ result: { value: T } }>("Runtime.evaluate", { expression, returnByValue: true }))
      ?.result.value;
  const quiet = async () => {
    const until = performance.now() + budgetMs * slowed;
    last = performance.now();
    let stands = false;
    while (!stands || told.length === 0 || held.length > 0 || performance.now() - last < quietMs) {
      if (performance.now() > until) {
        problems.add(
          `not over within ${(budgetMs * slowed) / 1000} s: ${!stands ? "its words never stood" : told.length === 0 ? "it never told HQ its opening" : "it keeps asking"}`,
        );
        return;
      }
      await NodeTimersPromises.setTimeout(25);
      const asked = performance.now();
      stands =
        (await evaluate<boolean>(`document.querySelector(${JSON.stringify(words)}) !== null`)) ===
        true;
      // A page that answers late is still drawing: what it draws may ask.
      if (performance.now() - asked > 50) last = performance.now();
      if (performance.now() - last > restMs && answerNext()) last = performance.now();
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
          `${process.env["OPENING_SHOT"]}-${size}.png`,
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

async function count(names: readonly string[], slowed = 1) {
  const queue = sizes.flatMap((size) => names.map((name) => ({ name, size }))).values();
  const opened = new Map<string, Opened>();
  await withBrowser(
    await testBrowserOf(
      NodePath.resolve(import.meta.dirname, ".."),
      process.env["MATE_CHROME_BIN"],
    ),
    async (devTools) => {
      await Promise.all(
        Array.from({ length: pagesAtOnce }, async () => {
          for (const { name, size } of queue)
            opened.set(`${name} ×${size}`, await open(devTools, openings[name]!, size, slowed));
        }),
      );
    },
    ["--host-resolver-rules=MAP * ~NOTFOUND", "--window-size=1440,900"],
  );
  return opened;
}

const started = performance.now();
const args = process.argv.slice(2);
const writes = args.includes("--write");
const named = args.filter((name) => name !== "--write");
const unknown = named.filter((name) => openings[name] === undefined);
if (unknown.length > 0)
  throw new Error(
    `No opening ${unknown.join(", ")}; there are ${Object.keys(openings).join(", ")}`,
  );
const names = named.length > 0 ? named : Object.keys(openings);
const ledger = NodeFS.existsSync(NodePath.join(import.meta.dirname, "..", openingsLedger))
  ? readOpeningsLedger()
  : {};
const opened = await count(names);
if (writes)
  // What the page does by itself may race on a slow machine: the ceiling holds every outcome.
  for (const slowed of [1, 1, 3, 6])
    for (const [name, again] of await count(names, slowed)) {
      const before = opened.get(name)!;
      opened.set(name, {
        questions: again.questions,
        told: again.told,
        problems: [...new Set([...before.problems, ...again.problems])],
        counts: Object.fromEntries(
          counted.map((what) => [what, Math.max(before.counts[what], again.counts[what])]),
        ) as Counts,
      });
    }
let red = false;
const written: Record<string, ReturnType<typeof ceilingOf>> = { ...ledger };
for (const name of names.flatMap((one) => sizes.map((size) => `${one} ×${size}`))) {
  const { counts, problems, questions, told } = opened.get(name)!;
  console.log(`${name}: ${counted.map((what) => `${what} ${counts[what]}`).join(", ")}`);
  if (process.env["OPENING_TOLD"]) console.log(`  ${JSON.stringify(told)}`);
  for (const problem of problems) console.error(`  ${problem}`);
  if (problems.length > 0) red = true;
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
    console.error(`  ${what} ${counts[what]}, at most ${ceiling[what]}`);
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
  `openings count · ${opened.size} openings · ${((performance.now() - started) / 1000).toFixed(1)}s`,
);
process.exit(red ? 1 : 0);
