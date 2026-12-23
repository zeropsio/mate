/**
 * The Mate's own browser reading a page of the web for a design: the container's `agent-browser`
 * CLI, run by this server itself in a session of its own (`design-page`), never through an agent
 * and never through zcp's tool, whose session is `default`. One read at a time, each a single
 * bounded batch (open at the asked width, a moment to settle, our snapshot script, close), and a
 * close after any failure, so no Chrome of ours outlives a read. zcp's recovery kills every Chrome
 * in the container: a read it cuts short ends as unreadable, never as a hang.
 *
 * Its pictures are fetched here too, each bounded and checked to be a picture by its bytes.
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Semaphore from "effect/Semaphore";
import { HttpClient, HttpClientRequest } from "effect/http";

import type { SnapshotNode } from "@t3tools/shared/design/io/snapshot";
import { snapshotScript } from "@t3tools/shared/design/io/snapshotScript";

import * as ProcessRunner from "../../processRunner.ts";

const SESSION = "design-page";
/** The whole read, open to close; a page that takes longer is said to have timed out. */
const READ_BOUND = Duration.seconds(20);
const CLOSE_BOUND = Duration.seconds(5);
/** What the batch may print: a large page's snapshot fits, a runaway console does not. */
const OUTPUT_CAP = 8 * 1024 * 1024;
/** How long a page is given to draw after it loads (its fonts, its first script's work). */
const SETTLE_MS = 1500;
/** Elements a snapshot takes at most, and how deep. */
export const SNAPSHOT_LIMIT = 4000;
const SNAPSHOT_DEPTH = 96;
const PICTURE_BOUND = Duration.seconds(6);
const PICTURE_MAX_BYTES = 10 * 1024 * 1024;

/** One batch's commands, as the CLI reads them on its input. */
export const pageBatch = (url: string, width: number, selector: string | null): string =>
  JSON.stringify([
    ["open", url],
    ["set", "viewport", String(width), "900"],
    ["wait", String(SETTLE_MS)],
    ["eval", snapshotScript(selector, SNAPSHOT_LIMIT)],
    ["close"],
  ]);

export interface PageRead {
  readonly title: string;
  readonly snapshot: SnapshotNode;
  /** The page had more than a snapshot takes. */
  readonly cut: boolean;
}

export type PageAnswer =
  | { readonly kind: "read"; readonly page: PageRead }
  | { readonly kind: "unreadable"; readonly message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A snapshot as the page's script answered it, checked whole: a page may answer anything. */
export function decodeSnapshot(
  value: unknown,
  depth = 0,
  count = { nodes: 0 },
): SnapshotNode | null {
  if (!isRecord(value) || depth > SNAPSHOT_DEPTH || ++count.nodes > SNAPSHOT_LIMIT * 4) return null;
  if (typeof value.text === "string") return { text: value.text.slice(0, 4000) };
  if (typeof value.tag !== "string" || !/^[a-z][a-z0-9-]*$/u.test(value.tag)) return null;
  const strings = (record: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!isRecord(record)) return out;
    for (const [name, entry] of Object.entries(record)) {
      if (typeof entry === "string" && /^[a-z-]+$/u.test(name) && entry.length <= 4000)
        out[name] = entry;
    }
    return out;
  };
  // Only the attributes a screen writes, and an address only of the web or a picture's own data.
  const attributes: Record<string, string> = {};
  for (const [name, entry] of Object.entries(strings(value.attributes))) {
    if (!["src", "alt", "href", "placeholder", "type"].includes(name)) continue;
    if ((name === "src" || name === "href") && !/^(https?:|data:image\/)/iu.test(entry)) continue;
    attributes[name] = entry;
  }
  const children: SnapshotNode[] = [];
  for (const child of Array.isArray(value.children) ? value.children : []) {
    const decoded = decodeSnapshot(child, depth + 1, count);
    if (decoded) children.push(decoded);
  }
  return {
    tag: value.tag,
    styles: strings(value.styles),
    attributes,
    children,
    ...(typeof value.svg === "string" && value.svg.length <= 60_000 && /^<svg[\s>]/u.test(value.svg)
      ? { svg: value.svg }
      : {}),
  };
}

/**
 * What the batch printed (one entry a command: `{ command, error, result, success }`, an eval's
 * value in its result's `result`) as the page read, or why it was not.
 */
export function readPageAnswer(stdout: string): PageAnswer {
  let steps: unknown;
  try {
    steps = JSON.parse(stdout);
  } catch {
    return { kind: "unreadable", message: "The browser's answer could not be read." };
  }
  if (!Array.isArray(steps))
    return { kind: "unreadable", message: "The browser's answer could not be read." };
  const failed = steps.find((step) => isRecord(step) && step.success === false);
  const evaluated = steps.find(
    (step) => isRecord(step) && Array.isArray(step.command) && step.command[0] === "eval",
  ) as Record<string, unknown> | undefined;
  if (!evaluated || evaluated.success !== true) {
    const words = isRecord(failed) && typeof failed.error === "string" ? failed.error : "";
    return {
      kind: "unreadable",
      message: words ? `The page could not be read: ${words}` : "The page could not be read.",
    };
  }
  const value = isRecord(evaluated.result) ? evaluated.result.result : undefined;
  let read: unknown;
  try {
    read = typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    return { kind: "unreadable", message: "The page answered something that is no page." };
  }
  if (!isRecord(read))
    return { kind: "unreadable", message: "The page answered something that is no page." };
  if (typeof read.error === "string") return { kind: "unreadable", message: read.error };
  const snapshot = decodeSnapshot(read.snapshot);
  if (snapshot === null || "text" in snapshot) {
    return { kind: "unreadable", message: "The page showed nothing to bring in." };
  }
  return {
    kind: "read",
    page: {
      title: typeof read.title === "string" ? read.title.slice(0, 120) : "",
      snapshot,
      cut: read.truncated === true,
    },
  };
}

export interface DesignBrowserShape {
  /** Whether the container's browser is there: outside it the press is not offered. */
  readonly available: Effect.Effect<boolean>;
  /** Reads a page; `busy` while another read is under way. */
  readonly read: (
    url: string,
    width: number,
    selector: string | null,
  ) => Effect.Effect<PageAnswer | { readonly kind: "busy" } | { readonly kind: "timed_out" }>;
  /** A picture's bytes from its address, or why it stays at its address. */
  readonly picture: (
    url: string,
  ) => Effect.Effect<
    { readonly kind: "copied"; readonly bytes: Uint8Array } | { readonly kind: "left" }
  >;
}

export class DesignBrowser extends Context.Service<DesignBrowser, DesignBrowserShape>()(
  "t3/zerops/design/designBrowser",
) {}

export const make = Effect.fn("DesignBrowser.make")(function* () {
  const runner = yield* ProcessRunner.ProcessRunner;
  const http = yield* HttpClient.HttpClient;
  const lock = yield* Semaphore.make(1);

  // There when it answers its version; not run at all, it is not there.
  const available = yield* Effect.cached(
    Effect.result(
      runner.run({ command: "agent-browser", args: ["--version"], timeout: Duration.seconds(5) }),
    ).pipe(Effect.map((answer) => answer._tag === "Success" && answer.success.code === 0)),
  );

  const close = runner
    .run({ command: "agent-browser", args: ["--session", SESSION, "close"], timeout: CLOSE_BOUND })
    .pipe(Effect.ignore);

  const read: DesignBrowserShape["read"] = (url, width, selector) =>
    lock
      .withPermitsIfAvailable(1)(
        Effect.result(
          runner.run({
            command: "agent-browser",
            args: ["--session", SESSION, "batch", "--json"],
            stdin: pageBatch(url, width, selector),
            timeout: READ_BOUND,
            timeoutBehavior: "timedOutResult",
            maxOutputBytes: OUTPUT_CAP,
            outputMode: "truncate",
          }),
        ).pipe(
          Effect.map((ran): PageAnswer | { readonly kind: "timed_out" } => {
            if (ran._tag === "Failure") {
              return { kind: "unreadable", message: "The browser did not answer." };
            }
            const output = ran.success;
            return output.timedOut
              ? { kind: "timed_out" }
              : output.stdoutTruncated
                ? { kind: "unreadable", message: "The page is larger than a screen takes." }
                : readPageAnswer(output.stdout);
          }),
          // Whatever happened, no Chrome of this session outlives the read.
          Effect.tap((answer) => (answer.kind === "read" ? Effect.void : close)),
        ),
      )
      .pipe(
        Effect.map((answer) =>
          Option.isSome(answer) ? answer.value : ({ kind: "busy" } as const),
        ),
      );

  const left = { kind: "left" } as const;
  const picture: DesignBrowserShape["picture"] = (url) =>
    Effect.result(
      http.execute(HttpClientRequest.get(url)).pipe(
        Effect.flatMap((response) =>
          response.status >= 200 && response.status < 300
            ? Effect.map(response.arrayBuffer, (buffer) => new Uint8Array(buffer))
            : Effect.succeed(null),
        ),
        Effect.timeoutOption(PICTURE_BOUND),
      ),
    ).pipe(
      Effect.map((answer) => {
        if (answer._tag === "Failure" || Option.isNone(answer.success)) return left;
        const bytes = answer.success.value;
        return bytes !== null && bytes.length <= PICTURE_MAX_BYTES
          ? ({ kind: "copied", bytes } as const)
          : left;
      }),
    );

  return DesignBrowser.of({ available, read, picture });
});

export const layer = Layer.effect(DesignBrowser, make());

/**
 * An address a design may bring in: another site's page over http or https. Not the container's
 * own loopback, whose local routes answer only agents inside it.
 */
export function pageAddress(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^\[|\]$/gu, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.startsWith("127.") ||
    host === "::1" ||
    host === "0.0.0.0"
  ) {
    return null;
  }
  return url.href;
}

/** A brought page's screen file: its title, its width, and what it holds. */
export function pageScreenText(
  title: string,
  width: number,
  address: string,
  html: string,
): string {
  const escape = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const body = html
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
  return `<!doctype html>\n<title>${escape(title || "Page")}</title>\n<meta name="viewport" content="width=${width}" />\n<!-- Brought in from ${escape(address).replaceAll("--", "-\\u2010")} -->\n<body>\n${body}\n</body>\n`;
}
