// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The open app's window on a Mac, live: `GET /window` answers with messages for as long as the asker
 * stays, each a JSON line, then `size` bytes when it announces them.
 *
 * - `{"type":"frame","size","mimeType","width","height","bounds"}` then the image: `width` and
 *   `height` are its pixels, `bounds` the window's rect on screen in points (what a click presses)
 *   and, as `window`, its number;
 * - `{"type":"state","status":"no-app"|"no-window"|"no-capture"}`;
 * - `{"type":"tick"}`: nothing changed since the last frame.
 *
 * The streamer (`connector/window-stream.swift`) follows the window as it changes. Without it, or when it stops,
 * or while it would show a window behind another one of the app, one capture at a time is taken,
 * silently: `screencapture -x -o -l <window>` raises nothing.
 *
 * @module computer/host/window
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

const LONGEST_SIDE = 1600;
const STREAMER_FPS = 12;
const CAPTURE_EVERY_MS = 400;
const RESOLVE_EVERY_MS = 2_000;
/** The streamer turns to the window that came to the front within half a second. */
const STREAMER_TURNS_MS = 600;
const STEP_TIMEOUT_MS = 12_000;

export interface HostWindow {
  readonly number: number;
  /** Its place in the list the streamer reads, which macOS does not sort by what is in front. */
  readonly listed?: number;
  readonly layer: number;
  readonly onscreen: boolean;
  /** It stands on one of the person's desktops, in front of them or not: a closed one lingers on none. */
  readonly standing?: boolean;
  readonly alpha?: number;
  readonly bounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

/** Finds the app (bundle id, name or .app path) and lists its windows, front to back. */
const WINDOWS_JXA = [
  "ObjC.import('AppKit');",
  "ObjC.import('CoreGraphics');",
  "ObjC.bindFunction('CGSMainConnectionID', ['int', []]);",
  "ObjC.bindFunction('CGSCopySpacesForWindows', ['id', ['int', 'int', 'id']]);",
  "function standing(number) {",
  "  try { return $.CGSCopySpacesForWindows($.CGSMainConnectionID(), 7, $([number])).count > 0; } catch (none) { return false; }",
  "}",
  "function run(argv) {",
  "  var wanted = argv[0];",
  "  var app = null;",
  "  var byId = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(wanted);",
  "  if (byId.count > 0) app = byId.objectAtIndex(0);",
  "  if (!app) {",
  "    var running = $.NSWorkspace.sharedWorkspace.runningApplications;",
  "    for (var i = 0; i < running.count; i++) {",
  "      var candidate = running.objectAtIndex(i);",
  "      var name = ObjC.unwrap(candidate.localizedName);",
  "      var path = candidate.bundleURL.isNil() ? '' : ObjC.unwrap(candidate.bundleURL.path);",
  "      if (name === wanted || path === wanted || name + '.app' === wanted) { app = candidate; break; }",
  "    }",
  "  }",
  "  if (!app) return JSON.stringify({ running: false, windows: [] });",
  "  var pid = app.processIdentifier;",
  "  var id = app.bundleIdentifier.isNil() ? '' : ObjC.unwrap(app.bundleIdentifier);",
  "  var first = id === '' ? null : $.NSRunningApplication.runningApplicationsWithBundleIdentifier(id).objectAtIndex(0);",
  "  var bundle = first && first.processIdentifier === pid ? id : undefined;",
  "  var info = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionAll, $.kCGNullWindowID))) || [];",
  "  var windows = [];",
  "  var front = (ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID))) || []).map(function (w) { return w.kCGWindowNumber; });",
  "  var depth = function (w) { var at = front.indexOf(w.kCGWindowNumber); return at < 0 ? front.length : at; };",
  "  var sorted = info.map(function (w, at) { return { w: w, at: at }; }).sort(function (a, b) { return depth(a.w) - depth(b.w) || a.at - b.at; });",
  "  for (var j = 0; j < sorted.length; j++) {",
  "    var w = sorted[j].w;",
  "    if (w.kCGWindowOwnerPID !== pid || !w.kCGWindowBounds) continue;",
  "    windows.push({ number: w.kCGWindowNumber, listed: sorted[j].at, layer: w.kCGWindowLayer, onscreen: !!w.kCGWindowIsOnscreen, standing: !!w.kCGWindowIsOnscreen || (w.kCGWindowLayer === 0 && standing(w.kCGWindowNumber)), alpha: w.kCGWindowAlpha === undefined ? 1 : w.kCGWindowAlpha,",
  "      bounds: { x: w.kCGWindowBounds.X, y: w.kCGWindowBounds.Y, width: w.kCGWindowBounds.Width, height: w.kCGWindowBounds.Height } });",
  "  }",
  "  return JSON.stringify({ running: true, bundle: bundle, windows: windows });",
  "}",
].join("\n");

/**
 * The window to show: the frontmost ordinary one (layer 0), on screen before off it; tiny and
 * invisible helper windows never count.
 */
export const pickWindow = (windows: ReadonlyArray<HostWindow>): HostWindow | undefined => {
  const usable = windows.filter(
    (window) =>
      window.layer === 0 &&
      window.bounds.width > 40 &&
      window.bounds.height > 40 &&
      (window.alpha ?? 1) > 0,
  );
  return usable.find((window) => window.onscreen) ?? usable[0];
};

/** The one the streamer shows by the same rule: with two windows open it may not be the one in front. */
export const streamedWindow = (windows: ReadonlyArray<HostWindow>): HostWindow | undefined =>
  pickWindow([...windows].sort((one, other) => (one.listed ?? 0) - (other.listed ?? 0)));

/** A JPEG's pixel size from its own header; undefined for anything else. */
export const jpegSize = (
  bytes: Buffer,
): { readonly width: number; readonly height: number } | undefined => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff;) {
    const marker = bytes[at + 1]!;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const startOfFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (startOfFrame)
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return undefined;
};

const step = (file: string, args: ReadonlyArray<string>) =>
  new Promise<string | undefined>((resolve) => {
    NodeChildProcess.execFile(
      file,
      [...args],
      { timeout: STEP_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => resolve(error === null ? String(stdout) : undefined),
    );
  });
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The app as it runs now; `bundle` only where that id names this very copy of it. */
export const appNow = async (
  app: string,
): Promise<{
  readonly running: boolean;
  readonly bundle?: string;
  readonly windows: ReadonlyArray<HostWindow>;
}> => {
  const said = await step("/usr/bin/osascript", ["-l", "JavaScript", "-e", WINDOWS_JXA, app]);
  return said === undefined ? { running: false, windows: [] } : JSON.parse(said);
};

/**
 * What there is to show: a closed window may linger, one on another desktop is as open as before.
 * `streamed`: the streamer shows this very one.
 */
const windowOf = async (
  app: string,
  offScreenToo: boolean,
): Promise<(HostWindow & { readonly streamed: boolean }) | "no-app" | "no-window"> => {
  const found = await appNow(app);
  if (!found.running) return "no-app";
  const window = pickWindow(
    offScreenToo ? found.windows : found.windows.filter((one) => one.standing),
  );
  return window === undefined
    ? "no-window"
    : { ...window, streamed: streamedWindow(found.windows)?.number === window.number };
};

interface StreamerHead {
  readonly type?: string;
  readonly size?: number;
  readonly bounds?: HostWindow["bounds"];
}

/**
 * Whole messages out of what the streamer writes, so stopping it never leaves half of one. It does not
 * say which window it shows, so its frames name the one last `seen` in it: when that was another, the
 * last frame goes out again under the right number, since a still window sends no next one.
 */
export const makeNamedFrames = (heard: (head: StreamerHead) => void) => {
  let rest = Buffer.alloc(0);
  let window: number | undefined;
  let last: { readonly head: StreamerHead; readonly bytes: Buffer } | undefined;
  const named = ({ head, bytes }: NonNullable<typeof last>): Buffer => {
    const { bounds } = head;
    const said = bounds === undefined ? head : { ...head, bounds: { ...bounds, window } };
    return Buffer.concat([Buffer.from(`${JSON.stringify(said)}\n`), bytes]);
  };
  return {
    push: (chunk: Buffer): Buffer => {
      rest = Buffer.concat([rest, chunk]);
      const messages: Buffer[] = [];
      while (true) {
        const line = rest.indexOf(0x0a);
        if (line < 0) break;
        const head = JSON.parse(rest.toString("utf8", 0, line)) as StreamerHead;
        const end = line + 1 + (head.size ?? 0);
        if (rest.length < end) break;
        heard(head);
        const message = { head, bytes: rest.subarray(line + 1, end) };
        // Of a window that closed nothing is sent again.
        if (head.type !== "tick") last = head.bounds === undefined ? undefined : message;
        messages.push(named(message));
        rest = rest.subarray(end);
      }
      return Buffer.concat(messages);
    },
    /** The picture is of this window: the last frame again when it went out under another number. */
    seen: (number: number): Buffer | undefined => {
      if (window === number) return undefined;
      window = number;
      return last === undefined ? undefined : named(last);
    },
  };
};

/** Through the streamer until the asker leaves, the window does or another is in front ("hidden"), or it stops. */
const throughStreamer = (
  streamer: string,
  app: string,
  offScreenToo: boolean,
  started: number,
  to: NodeStream.Writable,
  seen: (window: number) => void,
) =>
  new Promise<"hidden" | "stopped">((resolve) => {
    const child = NodeChildProcess.spawn(
      streamer,
      [app, String(STREAMER_FPS), String(LONGEST_SIDE)],
      {
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    let hidden = false;
    let ended = false;
    const leave = () => child.kill();
    const goOn = () => child.stdout.resume();
    let before: number | undefined;
    let next: ReturnType<typeof setTimeout> | undefined;
    const lookIn = (ms: number) => {
      clearTimeout(next);
      if (!offScreenToo && !ended) next = setTimeout(look, ms);
    };
    const look = () =>
      void windowOf(app, false).then((window) => {
        if (typeof window === "string" || !window.streamed) {
          hidden = true;
          return leave();
        }
        const same = window.number === before;
        before = window.number;
        if (same) isOf(window.number);
        lookIn(same ? RESOLVE_EVERY_MS : STREAMER_TURNS_MS);
      });
    lookIn(RESOLVE_EVERY_MS);
    let place: string | undefined;
    const frames = makeNamedFrames(({ bounds }) => {
      if (bounds === undefined || JSON.stringify(bounds) === place) return;
      // Another place may be another window: a dialog, or the one behind a closed one.
      if (place !== undefined) lookIn(0);
      place = JSON.stringify(bounds);
    });
    const isOf = (window: number) => {
      const again = frames.seen(window);
      seen(window);
      if (again !== undefined && !ended && !hidden) to.write(again);
    };
    const end = () => {
      ended = true;
      clearTimeout(next);
      to.off("close", leave);
      to.off("drain", goOn);
      resolve(hidden ? "hidden" : "stopped");
    };
    child.on("error", end);
    child.on("close", end);
    child.stdout.on("data", (chunk: Buffer) => {
      if (before === undefined) isOf((before = started));
      const messages = frames.push(chunk);
      if (!hidden && messages.length > 0 && !to.write(messages)) child.stdout.pause();
    });
    to.on("close", leave);
    to.on("drain", goOn);
  });

/**
 * The app's window for as long as the asker stays: for the tab only one that is open, on whichever
 * desktop; the Mate's own look takes one `offScreenToo`. `seen` hears which
 * window the picture is of.
 */
export const streamWindow = async (
  app: string,
  streamer: string | undefined,
  offScreenToo: boolean,
  to: NodeStream.Writable,
  seen: (window: number) => void = () => {},
): Promise<void> => {
  let open = true;
  to.on("close", () => {
    open = false;
  });
  const say = (head: object, bytes?: Buffer) => {
    if (!open) return;
    to.write(`${JSON.stringify(bytes === undefined ? head : { ...head, size: bytes.length })}\n`);
    if (bytes !== undefined) to.write(bytes);
  };
  const file = NodePath.join(
    NodeOS.tmpdir(),
    `zerops-mate-window-${process.pid}-${Date.now()}.jpg`,
  );
  let window: Awaited<ReturnType<typeof windowOf>> = "no-app";
  let resolvedAt = 0;
  let failures = 0;
  let said = "";
  let last: { readonly bytes: Buffer; readonly window: string } | undefined;
  let live = streamer;
  while (open) {
    if (Date.now() - resolvedAt >= RESOLVE_EVERY_MS) {
      window = await windowOf(app, offScreenToo);
      resolvedAt = Date.now();
      // The asker left meanwhile: nothing starts for them.
      if (!open) return;
    }
    if (typeof window === "string") {
      last = undefined;
      say(said === window ? { type: "tick" } : { type: "state", status: window });
      said = window;
      await sleep(RESOLVE_EVERY_MS / 2);
      continue;
    }
    if (live !== undefined && window.streamed) {
      said = "";
      last = undefined;
      if ((await throughStreamer(live, app, offScreenToo, window.number, to, seen)) === "stopped")
        live = undefined;
      resolvedAt = 0;
      continue;
    }
    const taken = await step("/usr/sbin/screencapture", [
      "-x",
      "-o",
      "-l",
      String(window.number),
      "-t",
      "jpg",
      file,
    ]);
    if (taken !== undefined) await step("/usr/bin/sips", ["-Z", String(LONGEST_SIDE), file]);
    const bytes = NodeFS.existsSync(file) ? NodeFS.readFileSync(file) : undefined;
    NodeFS.rmSync(file, { force: true });
    const size = bytes === undefined ? undefined : jpegSize(bytes);
    if (bytes === undefined || size === undefined) {
      failures += 1;
      resolvedAt = 0;
      const refused = failures >= 3 && said !== "no-capture";
      say(refused ? { type: "state", status: "no-capture" } : { type: "tick" });
      if (refused) {
        said = "no-capture";
        last = undefined;
      }
    } else {
      failures = 0;
      said = "";
      const taken = { bytes, window: JSON.stringify([window.number, window.bounds]) };
      // Moved, the same picture is pressed at another place.
      if (last?.window === taken.window && last.bytes.equals(bytes)) say({ type: "tick" });
      else {
        const bounds = { ...window.bounds, window: window.number };
        say({ type: "frame", mimeType: "image/jpeg", ...size, bounds }, bytes);
      }
      seen(window.number);
      last = taken;
    }
    await sleep(CAPTURE_EVERY_MS);
  }
};
