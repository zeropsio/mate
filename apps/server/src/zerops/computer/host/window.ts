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
 * or while it would show a closed window that lingers, one capture at a time is taken,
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
const STEP_TIMEOUT_MS = 12_000;

export interface HostWindow {
  readonly number: number;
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
  "    windows.push({ number: w.kCGWindowNumber, layer: w.kCGWindowLayer, onscreen: !!w.kCGWindowIsOnscreen, standing: !!w.kCGWindowIsOnscreen || (w.kCGWindowLayer === 0 && standing(w.kCGWindowNumber)), alpha: w.kCGWindowAlpha === undefined ? 1 : w.kCGWindowAlpha,",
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
  // A bar the app floats over the screen ("sharing your screen") is no window to work in.
  const whole = usable.filter(({ bounds }) => bounds.width >= 160 && bounds.height >= 100);
  const among = whole.length > 0 ? whole : usable;
  return among.find((window) => window.onscreen) ?? among[0];
};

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

let pictures = 0;
/**
 * A window as it looks now, whatever stands before it: silent, and it raises nothing. Its longest side
 * is `longest` where that is less than the most a picture has.
 */
export const pictureOf = async (
  window: number,
  longest = LONGEST_SIDE,
): Promise<
  { readonly bytes: Buffer; readonly width: number; readonly height: number } | undefined
> => {
  pictures += 1;
  const file = NodePath.join(NodeOS.tmpdir(), `zerops-mate-window-${process.pid}-${pictures}.jpg`);
  const shot = ["-x", "-o", "-l", String(window), "-t", "jpg", file];
  const taken = await step("/usr/sbin/screencapture", shot);
  const side = String(Math.round(Math.min(LONGEST_SIDE, longest)));
  if (taken !== undefined) await step("/usr/bin/sips", ["-Z", side, file]);
  const bytes = NodeFS.existsSync(file) ? NodeFS.readFileSync(file) : undefined;
  NodeFS.rmSync(file, { force: true });
  const size = bytes === undefined ? undefined : jpegSize(bytes);
  return bytes === undefined || size === undefined ? undefined : { bytes, ...size };
};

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
 * `streamed`: the streamer, which knows no closed one from an open one, shows this very one.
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
    : { ...window, streamed: pickWindow(found.windows)?.number === window.number };
};

interface StreamerHead {
  readonly type?: string;
  readonly size?: number;
  readonly bounds?: HostWindow["bounds"] & { readonly window: number };
}

/** Whole messages out of what the streamer writes, so stopping it never leaves half of one. */
export const makeWhole = (heard: (head: StreamerHead) => void) => {
  let rest = Buffer.alloc(0);
  return (chunk: Buffer): Buffer => {
    rest = Buffer.concat([rest, chunk]);
    let whole = 0;
    while (true) {
      const line = rest.indexOf(0x0a, whole);
      if (line < 0) break;
      const head = JSON.parse(rest.toString("utf8", whole, line)) as StreamerHead;
      const end = line + 1 + (head.size ?? 0);
      if (rest.length < end) break;
      heard(head);
      whole = end;
    }
    const messages = rest.subarray(0, whole);
    rest = rest.subarray(whole);
    return messages;
  };
};

/** How the streamer ends when the person pressed Stop Sharing in the Mac's menu bar. */
const UNSHARED_EXIT = 76;

/**
 * Through the streamer until the asker leaves, the window does or another is in front ("hidden"), the
 * person stops the sharing ("unshared"), or it stops.
 */
export const throughStreamer = (
  streamer: string,
  app: string,
  offScreenToo: boolean,
  to: NodeStream.Writable,
  seen: (window: number) => void,
) =>
  new Promise<"hidden" | "unshared" | "stopped">((resolve) => {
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
        lookIn(RESOLVE_EVERY_MS);
      });
    lookIn(RESOLVE_EVERY_MS);
    let place: string | undefined;
    const whole = makeWhole(({ bounds }) => {
      if (bounds === undefined) return;
      seen(bounds.window);
      const now = JSON.stringify(bounds);
      // Another place or window: a dialog, or the one behind a closed one.
      if (place !== undefined && now !== place) lookIn(0);
      place = now;
    });
    const end = (code?: number | null) => {
      ended = true;
      clearTimeout(next);
      to.off("close", leave);
      to.off("drain", goOn);
      resolve(code === UNSHARED_EXIT ? "unshared" : hidden ? "hidden" : "stopped");
    };
    child.on("error", () => end());
    // Heard before the pipe drains, which a slow link holds up.
    child.on("exit", (code) => {
      if (code === UNSHARED_EXIT) end(code);
    });
    child.on("close", end);
    child.stdout.on("data", (chunk: Buffer) => {
      if (hidden || ended) return;
      const messages = whole(chunk);
      if (messages.length > 0 && !to.write(messages)) child.stdout.pause();
    });
    to.on("close", leave);
    to.on("drain", goOn);
  });

/**
 * The app's window for as long as the asker stays: for the tab only one that is open, on whichever
 * desktop; the Mate's own look takes one `offScreenToo`. `seen` hears which
 * window the picture is of. "unshared": the person stopped it on the Mac, so no other way is tried.
 */
export const streamWindow = async (
  app: string,
  streamer: string | undefined,
  offScreenToo: boolean,
  to: NodeStream.Writable,
  seen: (window: number) => void = () => {},
): Promise<"unshared" | undefined> => {
  let open = true;
  to.on("close", () => {
    open = false;
  });
  const say = (head: object, bytes?: Buffer) => {
    if (!open) return;
    to.write(`${JSON.stringify(bytes === undefined ? head : { ...head, size: bytes.length })}\n`);
    if (bytes !== undefined) to.write(bytes);
  };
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
      if (!open) return undefined;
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
      const ended = await throughStreamer(live, app, offScreenToo, to, seen);
      if (ended === "unshared") return ended;
      if (ended === "stopped") live = undefined;
      resolvedAt = 0;
      continue;
    }
    const made = await pictureOf(window.number);
    if (made === undefined) {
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
      const { bytes, ...size } = made;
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
  return undefined;
};
