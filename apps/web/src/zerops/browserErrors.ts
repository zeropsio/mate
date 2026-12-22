/**
 * What broke in this page, told to HQ's log (HQ's spec/sign-in.md, browser error): the error's
 * name, its place in our files, the route's pattern and the web's build. An error's message, the
 * address and the page's words never leave the browser: a message can quote what a person wrote.
 * An error with no place in our own files (an extension's, the network's) is nobody's to repair
 * here and is not told. Each error is told once per tab and build, a few at most; whatever fails
 * while telling is swallowed, so neither the page nor signing in notices.
 */
import { shownHqNavigationAtom, type BrowserError } from "@t3tools/client-runtime/data";
import type { AtomRegistry } from "effect/reactivity";

import { reportBrowserError } from "../connection/platform";
import { staleChunkRecovery } from "../lib/staleChunk";

/** A tab tells this many: HQ keeps one small allowance per person for every tab they have open. */
export const BROWSER_ERRORS_PER_TAB = 5;

const TOLD_KEY = "mate:browser-errors-told";
const FRAMES = 4;

/** HQ refuses anything outside these, so nothing else is sent. */
const ERROR_NAME = /^[A-Za-z_$][A-Za-z0-9_$./-]{0,63}$/u;
const ROUTE = /^\/[A-Za-z0-9_$./-]{0,199}$/u;
const SCRIPT_FILE = /^[A-Za-z0-9_.$~+-]{1,90}\.[cm]?[jt]sx?$/u;
/** One frame's line, as Chrome (`at f (url:1:2)`) and Safari or Firefox (`f@url:1:2`) write it. */
const FRAME_LINE = /^(?:\s*at\s.*?|[^@]*@)\(?(https?:\/\/\S+):(\d{1,7}):(\d{1,7})\)?\s*$/u;

/** `file:line:column` when `address` is a script this page's origin serves. */
function placeIn(address: string, line: string, column: string, origin: string): string | null {
  try {
    const url = new URL(address);
    const file = decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf("/") + 1));
    return url.origin === origin && SCRIPT_FILE.test(file) ? `${file}:${line}:${column}` : null;
  } catch {
    return null;
  }
}

/** The nearest frames of ours in a stack; none of its other text is read into the answer. */
function placesOf(stack: string, origin: string): string[] {
  return stack
    .split("\n")
    .flatMap((text) => {
      const [, address, line, column] = FRAME_LINE.exec(text) ?? [];
      if (address === undefined || line === undefined || column === undefined) return [];
      return placeIn(address, line, column, origin) ?? [];
    })
    .slice(0, FRAMES);
}

/** An error's stack without its message, which Chrome writes at the stack's start. */
function framesText(error: Error): string {
  const stack = typeof error.stack === "string" ? error.stack : "";
  const at = error.message === "" ? -1 : stack.indexOf(error.message);
  const opensWithMessage = at !== -1 && /^(?:[^\s@]*: )?$/u.test(stack.slice(0, at));
  return opensWithMessage ? stack.slice(at + error.message.length) : stack;
}

/** Where the browser itself says an error happened (`ErrorEvent`), for a thrown non-error. */
/** An error and what it says caused it, outermost first. */
function causesOf(error: unknown): readonly Error[] {
  const causes: Error[] = [];
  for (let at = error; at instanceof Error && causes.length < 5; at = at.cause) causes.push(at);
  return causes;
}

interface ThrownAt {
  readonly address: string;
  readonly line: number;
  readonly column: number;
}

/** What HQ is told of an error; `null` when it has no place in our files or is no failure. */
export function browserErrorOf(
  source: BrowserError["source"],
  error: unknown,
  page: {
    readonly origin: string;
    readonly routeId: string;
    readonly componentStack?: string | null | undefined;
    readonly thrownAt?: ThrownAt | undefined;
  },
): BrowserError | null {
  const known = error instanceof Error;
  const causes = causesOf(error);
  // An abort is our own cancelled work.
  if (causes.some((cause) => cause.name === "AbortError")) return null;
  // The cause says what broke: React reports a draw it repeated as an error of its own around ours.
  const broke = causes.findLast((cause) => placesOf(framesText(cause), page.origin).length > 0);
  const places = broke === undefined ? [] : placesOf(framesText(broke), page.origin);
  if (places.length === 0 && known)
    places.push(...placesOf(page.componentStack ?? "", page.origin));
  if (places.length === 0 && page.thrownAt !== undefined) {
    const { address, line, column } = page.thrownAt;
    const place = placeIn(address, String(line), String(column), page.origin);
    if (place !== null) places.push(place);
  }
  const route = page.routeId === "__root__" ? "/" : page.routeId;
  if (places.length === 0 || !ROUTE.test(route)) return null;
  const named = broke ?? causes[0];
  const name = named !== undefined && ERROR_NAME.test(named.name) ? named.name : "Error";
  return { source, name, place: places.join(" "), route };
}

/** Tells each error once per tab and build; those met before HQ answered wait for it here. */
export function makeBrowserErrorTeller(host: {
  readonly build: string;
  readonly storage: () => Pick<Storage, "getItem" | "setItem">;
  readonly send: (orgId: string, error: BrowserError) => void;
}) {
  const told = new Set<string>();
  let waiting: BrowserError[] = [];
  let answering: string | null = null;
  try {
    const kept: unknown = JSON.parse(host.storage().getItem(TOLD_KEY) ?? "null");
    // Another build's places name other code, so its list ends with it.
    if (Array.isArray(kept) && kept[0] === host.build)
      for (const key of kept.slice(1)) if (typeof key === "string") told.add(key);
  } catch {
    // A tab that cannot remember still tells each error once per load.
  }
  const keyOf = (error: BrowserError) => `${error.name} ${error.place}`;
  const send = (orgId: string, error: BrowserError) => {
    if (told.size >= BROWSER_ERRORS_PER_TAB || told.has(keyOf(error))) return;
    told.add(keyOf(error));
    try {
      host.storage().setItem(TOLD_KEY, JSON.stringify([host.build, ...told]));
    } catch {
      // As above.
    }
    host.send(orgId, error);
  };
  return {
    tell(error: BrowserError): void {
      if (answering !== null) send(answering, error);
      else if (waiting.length < BROWSER_ERRORS_PER_TAB) waiting.push(error);
    },
    /** HQ of this organization answers this page. */
    answers(orgId: string): void {
      answering = orgId;
      const held = waiting;
      waiting = [];
      for (const error of held) send(orgId, error);
    },
  };
}

let teller: ReturnType<typeof makeBrowserErrorTeller> | null = null;
let routeId: () => string = () => "/";

function meet(
  source: BrowserError["source"],
  error: unknown,
  at: { readonly componentStack?: string | undefined; readonly thrownAt?: ThrownAt } = {},
): void {
  try {
    // A file a deploy replaced reloads the page into the new build: no fault of the code.
    if (staleChunkRecovery.recover(error)) return;
    const met = browserErrorOf(source, error, {
      origin: window.location.origin,
      routeId: routeId(),
      ...at,
    });
    if (met !== null) teller?.tell(met);
  } catch {
    // Telling is evidence only and cannot affect the page.
  }
}

/** Hears every error nothing in the page caught, for the page's life. */
export function hearBrowserErrors(currentRouteId: () => string | undefined): void {
  routeId = () => currentRouteId() ?? "/";
  teller = makeBrowserErrorTeller({
    build: import.meta.env.APP_BUILD,
    storage: () => window.sessionStorage,
    send: reportBrowserError,
  });
  window.addEventListener("error", (event) => {
    meet("uncaught", event.error, {
      thrownAt: { address: event.filename, line: event.lineno, column: event.colno },
    });
  });
  window.addEventListener("unhandledrejection", (event) => meet("rejection", event.reason));
}

/** React's `onCaughtError`: what any render boundary of the page caught. */
export function hearCaughtRender(
  error: unknown,
  info: { readonly componentStack?: string | undefined },
): void {
  // React writes a caught error to the console only while nothing takes this callback.
  console.error(error, info.componentStack);
  meet("render", error, { componentStack: info.componentStack });
}

/** The account's page tells once its HQ answers; what broke before then goes with it. */
export function bindAccountBrowserErrors(registry: AtomRegistry.AtomRegistry): () => void {
  return registry.subscribe(
    shownHqNavigationAtom,
    ({ orgId, link }) => {
      if (orgId !== null && link.kind === "live") teller?.answers(orgId);
    },
    { immediate: true },
  );
}
