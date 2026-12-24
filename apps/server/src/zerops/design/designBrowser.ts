/**
 * The Mate's own browser reading a page of the web for a design: the container's `agent-browser`
 * CLI, run by this server itself in a session of its own (`design-page`), never through an agent
 * and never through zcp's tool, whose session is `default`. One read at a time, each a single
 * bounded batch (open at the asked width, a moment to settle, down the page and back, the
 * canvases' pictures, our snapshot script, close), and a
 * close after any failure, so no Chrome of ours outlives a read. zcp's recovery kills every Chrome
 * in the container: a read it cuts short ends as unreadable, never as a hang.
 *
 * Its pictures and font files are fetched here too, each bounded; the design checks each by its
 * bytes. A picture the page drew itself comes in its own address.
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import { HttpClient, HttpClientRequest } from "effect/http";

import type { SnapshotFonts, SnapshotNode } from "@t3tools/shared/design/io/snapshot";
import { canvasScript, snapshotScript } from "@t3tools/shared/design/io/snapshotScript";
import {
  BOXES_LIMIT,
  boxesScript,
  decodeBoxes,
  type ElementBox,
} from "@t3tools/shared/design/io/elementBoxes";
import { BROUGHT_ATTRIBUTE } from "@t3tools/shared/design/compose";
import { broughtClassesFor } from "@t3tools/shared/design/io/brought";

import * as ProcessRunner from "../../processRunner.ts";

const SESSION = "design-page";
/** The whole read, open to close; a page that takes longer is said to have timed out. */
const READ_BOUND = Duration.seconds(30);
const CLOSE_BOUND = Duration.seconds(5);
/** What the batch may print: a large page's snapshot fits, a runaway console does not. */
const OUTPUT_CAP = 8 * 1024 * 1024;
/** How long a page is given to draw after it loads (its fonts, its first script's work). */
const SETTLE_MS = 1000;
/** Elements a snapshot takes at most, and how deep. */
export const SNAPSHOT_LIMIT = 4000;
const SNAPSHOT_DEPTH = 96;
const PICTURE_BOUND = Duration.seconds(6);
/** How long a review's page read waits behind other reads and its own, before it says `busy`. */
const PAGE_READ_QUEUE = Duration.seconds(75);
const PICTURE_MAX_BYTES = 10 * 1024 * 1024;

/** Windows the read scrolls down, so what a page shows on scrolling (and loads late) is there. */
const SCROLL_STEPS = 12;
const SCROLL_PAUSE_MS = 150;

/**
 * One batch's commands, as the CLI reads them on its input: open at the width, settle, down the
 * page a window at a time and back to its top, take the canvases' pictures, then the snapshot.
 */
export const pageBatch = (url: string, width: number, selector: string | null): string =>
  JSON.stringify([
    ["open", url],
    ["set", "viewport", String(width), "900"],
    ["wait", String(SETTLE_MS)],
    ...Array.from({ length: SCROLL_STEPS }, () => [
      ["scroll", "down", "900"],
      ["wait", String(SCROLL_PAUSE_MS)],
    ]).flat(),
    ["eval", "window.scrollTo(0, 0)"],
    ["wait", "600"],
    ["eval", canvasScript()],
    ["wait", "300"],
    ["eval", snapshotScript(selector, SNAPSHOT_LIMIT)],
    ["close"],
  ]);

/**
 * One picture's commands: as `pageBatch`, open at the width, settle, down the page and back (what a
 * page shows only on scrolling is in the picture, and its boxes match what `bringPage` brings),
 * then the whole page's picture into `file` and its visible elements' boxes as the last eval.
 */
export const pictureBatch = (url: string, width: number, file: string): string =>
  JSON.stringify([
    ["open", url],
    ["set", "viewport", String(width), "900"],
    ["wait", String(SETTLE_MS)],
    ...Array.from({ length: SCROLL_STEPS }, () => [
      ["scroll", "down", "900"],
      ["wait", String(SCROLL_PAUSE_MS)],
    ]).flat(),
    ["eval", "window.scrollTo(0, 0)"],
    ["wait", "600"],
    ["screenshot", "--full", file],
    ["eval", boxesScript(BOXES_LIMIT)],
    ["close"],
  ]);

/**
 * One page read for a change's review (`designs.readPage`): as `pictureBatch`, open at the width,
 * settle, down the page and back; with `file`, the whole page's picture there; then one eval that
 * answers where the browser ended, the page's whole height and its visible elements' boxes, each
 * with its look.
 */
export const pageReadBatch = (url: string, width: number, file: string | null): string =>
  JSON.stringify([
    ["open", url],
    ["set", "viewport", String(width), "900"],
    ["wait", String(SETTLE_MS)],
    ...Array.from({ length: SCROLL_STEPS }, () => [
      ["scroll", "down", "900"],
      ["wait", String(SCROLL_PAUSE_MS)],
    ]).flat(),
    ["eval", "window.scrollTo(0, 0)"],
    ["wait", "600"],
    ...(file === null ? [] : [["screenshot", "--full", file]]),
    [
      "eval",
      `JSON.stringify({ at: location.href, height: document.documentElement.scrollHeight, boxes: JSON.parse(${boxesScript(BOXES_LIMIT, true)}) })`,
    ],
    ["close"],
  ]);

export type PageReadAnswer =
  | {
      readonly kind: "read";
      readonly at: string;
      readonly height: number;
      readonly boxes: ReadonlyArray<ElementBox>;
      /** The whole page as a JPEG, where it was asked for. */
      readonly picture: Uint8Array | null;
    }
  | { readonly kind: "unreadable"; readonly message: string };

/** What a page read's batch printed, as where it ended, its height and boxes, or why not. */
export function readPageRead(
  stdout: string,
):
  | Omit<Extract<PageReadAnswer, { kind: "read" }>, "picture">
  | Extract<PageReadAnswer, { kind: "unreadable" }> {
  let steps: unknown;
  try {
    steps = JSON.parse(stdout);
  } catch {
    return { kind: "unreadable", message: "The browser's answer could not be read." };
  }
  if (!Array.isArray(steps))
    return { kind: "unreadable", message: "The browser's answer could not be read." };
  const failed = steps.find((step) => isRecord(step) && step.success === false);
  if (isRecord(failed)) {
    const words = typeof failed.error === "string" ? failed.error : "";
    return {
      kind: "unreadable",
      message: words ? `The page could not be read: ${words}` : "The page could not be read.",
    };
  }
  // Where it ended, its height and boxes are the batch's last eval.
  const evaluated = steps.findLast(
    (step) => isRecord(step) && Array.isArray(step.command) && step.command.at(0) === "eval",
  );
  const value =
    isRecord(evaluated) && isRecord(evaluated.result) ? evaluated.result.result : undefined;
  let answer: unknown;
  try {
    answer = typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    answer = null;
  }
  if (!isRecord(answer) || typeof answer.at !== "string" || pageAddressOf(answer.at) === null)
    return { kind: "unreadable", message: "The page answered something that is no page." };
  const height =
    typeof answer.height === "number" && Number.isFinite(answer.height)
      ? Math.min(100_000, Math.max(1, Math.round(answer.height)))
      : 900;
  return { kind: "read", at: answer.at, height, boxes: decodeBoxes(answer.boxes) };
}

/** An address the browser answered, checked: http or https only. */
const pageAddressOf = (text: string): string | null => {
  const url = URL.parse(text);
  return url === null || (url.protocol !== "http:" && url.protocol !== "https:") ? null : url.href;
};

export type PictureAnswer =
  | {
      readonly kind: "taken";
      readonly bytes: Uint8Array;
      readonly boxes: ReadonlyArray<ElementBox>;
    }
  | { readonly kind: "unreadable"; readonly message: string };

/** What a picture's batch printed, as the boxes its last eval answered, or why not. */
export function readPictureBoxes(
  stdout: string,
): { readonly kind: "boxes"; readonly boxes: ReadonlyArray<ElementBox> } | PictureAnswer {
  let steps: unknown;
  try {
    steps = JSON.parse(stdout);
  } catch {
    return { kind: "unreadable", message: "The browser's answer could not be read." };
  }
  if (!Array.isArray(steps))
    return { kind: "unreadable", message: "The browser's answer could not be read." };
  const failed = steps.find((step) => isRecord(step) && step.success === false);
  if (isRecord(failed)) {
    const words = typeof failed.error === "string" ? failed.error : "";
    return {
      kind: "unreadable",
      message: words ? `The page could not be taken: ${words}` : "The page could not be taken.",
    };
  }
  // The boxes are the batch's last eval; the one before it scrolls back to the top.
  const evaluated = steps.findLast(
    (step) => isRecord(step) && Array.isArray(step.command) && step.command.at(0) === "eval",
  );
  const value =
    isRecord(evaluated) && isRecord(evaluated.result) ? evaluated.result.result : undefined;
  let boxes: unknown = [];
  try {
    boxes = typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    boxes = [];
  }
  return { kind: "boxes", boxes: decodeBoxes(boxes) };
}

export interface PageRead {
  readonly title: string;
  readonly snapshot: SnapshotNode;
  /** The page had more than a snapshot takes. */
  readonly cut: boolean;
  readonly fonts: SnapshotFonts;
  /** The whole page's ground, a plain colour; null for a part of it. */
  readonly ground: string | null;
  /** One element read: its own size; null for the whole page. */
  readonly size: { readonly width: number; readonly height: number } | null;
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
    if (
      ![
        "src",
        "alt",
        "href",
        "placeholder",
        "type",
        "colspan",
        "rowspan",
        "name",
        "value",
        "checked",
        "selected",
      ].includes(name)
    )
      continue;
    if ((name === "colspan" || name === "rowspan") && !/^\d{1,3}$/u.test(entry)) continue;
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
  // The snapshot is the batch's last eval; those before it scroll and take canvases.
  const evaluated = steps.findLast(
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
      fonts: decodeFonts(read.fonts),
      ground:
        typeof read.ground === "string" && /^rgba?\([\d.,\s%/]+\)$/u.test(read.ground)
          ? read.ground
          : null,
      size: sizeOf(read.size),
    },
  };
}

/** A size the page's script answered, checked: whole pixels a screen may be. */
const sizeOf = (value: unknown): { width: number; height: number } | null => {
  if (!isRecord(value)) return null;
  const { width, height } = value;
  const fits = (side: unknown): side is number =>
    typeof side === "number" && Number.isInteger(side) && side > 0 && side <= 20_000;
  return fits(width) && fits(height) ? { width, height } : null;
};

const FACES = 24;
/** A page's fonts as its script answered them, checked: faces of the web only, Google's sheets. */
export function decodeFonts(value: unknown): SnapshotFonts {
  const none: SnapshotFonts = { faces: [], imports: [], missing: [], sheets: [] };
  if (!isRecord(value)) return none;
  const names = (list: unknown, cap: number) =>
    (Array.isArray(list) ? list : [])
      .filter((entry): entry is string => typeof entry === "string" && entry.length <= 200)
      .slice(0, cap);
  const faces = (Array.isArray(value.faces) ? value.faces : [])
    .filter(isRecord)
    .flatMap((face) => {
      const urls = names(face.urls, 4);
      const css = typeof face.css === "string" ? face.css : "";
      // One face's rule and nothing else; it names no address but its own files, each once, so
      // the screen, its files copied, asks no other site for anything.
      const named = [...css.matchAll(/url\("([^"]*)"\)/gu)].map((found) => found[1]);
      if (
        typeof face.family !== "string" ||
        !/^@font-face\s*\{[^{}<]*\}$/u.test(css) ||
        css.length > 4000 ||
        css.split("url(").length - 1 !== named.length ||
        named.length !== urls.length ||
        named.some((url, index) => url !== urls[index]) ||
        urls.some((url) => !/^https?:\/\/[^"'()\s]+$/iu.test(url))
      ) {
        return [];
      }
      return [{ family: face.family.slice(0, 200), css, urls }];
    })
    .slice(0, FACES);
  return {
    faces,
    imports: names(value.imports, 4).filter((url) =>
      /^https:\/\/fonts\.googleapis\.com\/css2?\?[^"'()<>\s]*$/u.test(url),
    ),
    missing: names(value.missing, 16),
    sheets: names(value.sheets, 6).filter((url) => /^https?:\/\/[^"'()<>\s]+$/iu.test(url)),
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
    /** In the dark colour scheme: what the page's `prefers-color-scheme` answers. */
    dark: boolean,
  ) => Effect.Effect<PageAnswer | { readonly kind: "busy" } | { readonly kind: "timed_out" }>;
  /** A picture of the whole page and its elements' boxes; `busy` while another read is under way. */
  readonly look: (
    url: string,
    width: number,
  ) => Effect.Effect<PictureAnswer | { readonly kind: "busy" } | { readonly kind: "timed_out" }>;
  /**
   * Where a page ends, its height and its elements' boxes (with `whole`, its picture too), waiting
   * its turn behind another read for up to `PAGE_READ_QUEUE`; `busy` past that.
   */
  readonly readPage: (
    url: string,
    width: number,
    whole: boolean,
  ) => Effect.Effect<PageReadAnswer | { readonly kind: "busy" } | { readonly kind: "timed_out" }>;
  /** A picture's (or a font's) bytes from its address, or why it stays at its address. */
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
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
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

  const read: DesignBrowserShape["read"] = (url, width, selector, dark) =>
    lock
      .withPermitsIfAvailable(1)(
        Effect.result(
          runner.run({
            command: "agent-browser",
            // Each read starts its own Chrome (none outlives it), so the scheme holds from the load.
            args: [
              "--session",
              SESSION,
              ...(dark ? ["--color-scheme", "dark"] : []),
              "batch",
              "--json",
            ],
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

  // The picture is written by the browser into a folder of this look's own, read, and gone with it.
  const look: DesignBrowserShape["look"] = (url, width) =>
    lock
      .withPermitsIfAvailable(1)(
        Effect.scoped(
          Effect.gen(function* () {
            const made = yield* Effect.result(
              fs.makeTempDirectoryScoped({ prefix: "design-picture-" }),
            );
            if (made._tag === "Failure")
              return { kind: "unreadable", message: "The picture had nowhere to go." } as const;
            const folder = made.success;
            const file = paths.join(folder, "page.png");
            const ran = yield* Effect.result(
              runner.run({
                command: "agent-browser",
                args: ["--session", SESSION, "batch", "--json"],
                stdin: pictureBatch(url, width, file),
                timeout: READ_BOUND,
                timeoutBehavior: "timedOutResult",
                maxOutputBytes: OUTPUT_CAP,
                outputMode: "truncate",
              }),
            );
            if (ran._tag === "Failure")
              return { kind: "unreadable", message: "The browser did not answer." } as const;
            if (ran.success.timedOut) return { kind: "timed_out" } as const;
            const read = readPictureBoxes(ran.success.stdout);
            if (read.kind !== "boxes") return read;
            const bytes = yield* Effect.result(fs.readFile(file));
            return bytes._tag === "Success"
              ? ({ kind: "taken", bytes: bytes.success, boxes: read.boxes } as const)
              : ({ kind: "unreadable", message: "The browser took no picture." } as const);
          }),
        ).pipe(
          // Whatever happened, no Chrome of this session outlives the look.
          Effect.tap(() => close),
        ),
      )
      .pipe(
        Effect.map((answer) =>
          Option.isSome(answer) ? answer.value : ({ kind: "busy" } as const),
        ),
      );

  // A review's reads wait their turn (a person puts notes on several pages); a design's do not.
  const readPage: DesignBrowserShape["readPage"] = (url, width, whole) =>
    lock
      .withPermits(1)(
        Effect.scoped(
          Effect.gen(function* () {
            const made = yield* Effect.result(
              fs.makeTempDirectoryScoped({ prefix: "design-page-read-" }),
            );
            if (made._tag === "Failure")
              return { kind: "unreadable", message: "The picture had nowhere to go." } as const;
            const file = whole ? paths.join(made.success, "page.jpg") : null;
            const ran = yield* Effect.result(
              runner.run({
                command: "agent-browser",
                args: [
                  "--session",
                  SESSION,
                  "--screenshot-format",
                  "jpeg",
                  "--screenshot-quality",
                  "72",
                  "batch",
                  "--json",
                ],
                stdin: pageReadBatch(url, width, file),
                timeout: READ_BOUND,
                timeoutBehavior: "timedOutResult",
                maxOutputBytes: OUTPUT_CAP,
                outputMode: "truncate",
              }),
            );
            if (ran._tag === "Failure")
              return { kind: "unreadable", message: "The browser did not answer." } as const;
            if (ran.success.timedOut) return { kind: "timed_out" } as const;
            const read = readPageRead(ran.success.stdout);
            if (read.kind !== "read") return read;
            if (file === null) return { ...read, picture: null };
            const bytes = yield* Effect.result(fs.readFile(file));
            return bytes._tag === "Success" && bytes.success.length <= PICTURE_MAX_BYTES
              ? { ...read, picture: bytes.success }
              : ({ kind: "unreadable", message: "The browser took no picture." } as const);
          }),
          // Whatever happened, cut short too, no Chrome of this session outlives the read; a read
          // given up while it waited its turn closes nothing of another's.
        ).pipe(Effect.ensuring(close)),
      )
      .pipe(
        Effect.timeoutOption(PAGE_READ_QUEUE),
        Effect.map((answer) =>
          Option.isSome(answer) ? answer.value : ({ kind: "busy" } as const),
        ),
      );

  const left = { kind: "left" } as const;
  const picture: DesignBrowserShape["picture"] = (url) =>
    url.startsWith("data:") ? Effect.succeed(pictureOfData(url)) : fetched(url);
  const fetched = (url: string) =>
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

  return DesignBrowser.of({ available, read, look, readPage, picture });
});

export const layer = Layer.effect(DesignBrowser, make());

/** A picture carried in its own address (a canvas's, a page's inline icon): its bytes. */
export function pictureOfData(
  url: string,
): { readonly kind: "copied"; readonly bytes: Uint8Array } | { readonly kind: "left" } {
  const found = /^data:image\/([a-z0-9.+-]+)(;[a-z0-9=;-]*)?,(.*)$/isu.exec(url);
  if (!found) return { kind: "left" };
  const base64 = /;base64/iu.test(found[2] ?? "");
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(
      base64
        ? Buffer.from(found[3]!, "base64")
        : Buffer.from(decodeURIComponent(found[3]!), "utf8"),
    );
  } catch {
    return { kind: "left" };
  }
  return bytes.length > 0 && bytes.length <= PICTURE_MAX_BYTES
    ? { kind: "copied", bytes }
    : { kind: "left" };
}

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

/**
 * What a brought page is called: its title without the site's name (`Pricing | Stripe` is
 * Pricing), and on a site's home the site's own name (`… | Zerops` is Zerops, `Linear – …` is
 * Linear): the part of the title its address names. At most about forty letters, at a word's
 * end. A page without a title is its site's address.
 */
export function pageName(title: string, address: string): string {
  const url = new URL(address);
  const parts = title
    .split(/\s+[|–—·•]\s+|\s+-\s+/u)
    .map((part) => part.trim())
    .filter(Boolean);
  const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/gu, "");
  const host = letters(url.hostname.replace(/^www\./u, ""));
  const isSite = (part: string) => letters(part).length > 1 && host.includes(letters(part));
  const site = parts.length > 1 ? parts.find(isSite) : undefined;
  const home = url.pathname === "/" || url.pathname === "";
  const chosen =
    (home && parts.length > 1
      ? (site ?? parts.reduce((short, part) => (part.length < short.length ? part : short)))
      : parts.find((part) => part !== site)) ?? url.hostname.replace(/^www\./u, "");
  if (chosen.length <= 40) return chosen;
  const cut = chosen.slice(0, 41);
  const end = cut.lastIndexOf(" ");
  return (end > 12 ? cut.slice(0, end) : chosen.slice(0, 40)).replace(/[\s,;:.–-]+$/u, "");
}

/** A brought page's screen file: its name, its width, its fonts' style, and what it holds. */
export function pageScreenText(
  name: string,
  width: number,
  address: string,
  style: string,
  html: string,
  ground: string | null,
  /** A piece's own height; null for a page, as high as it is. */
  height: number | null,
): string {
  const escape = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const body = html
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
  const fonts = style ? `<style>\n${style.replaceAll("</", "<\\/")}\n</style>\n` : "";
  const groundClass = ground
    ? ` class="${broughtClassesFor("background-color", ground).join(" ")}"`
    : "";
  return `<!doctype html>\n<title>${escape(name || "Page")}</title>\n<meta name="viewport" content="width=${width}${height === null ? "" : `, height=${height}`}" />\n<!-- Brought in from ${escape(address).replaceAll("--", "-\\u2010")} -->\n${fonts}<body ${BROUGHT_ATTRIBUTE}${groundClass}>\n${body}\n</body>\n`;
}
