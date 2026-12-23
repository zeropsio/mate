// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The open app's window on a Mac, live: `GET /window` answers with messages for as long as the asker
 * stays, each a JSON line, then `size` bytes when it announces them.
 *
 * - `{"type":"frame","size","mimeType","width","height","bounds"}` then the image: `width` and
 *   `height` are its pixels, `bounds` the window's rect on screen in points (what a click presses);
 * - `{"type":"state","status":"no-app"|"no-window"|"no-capture"}`;
 * - `{"type":"tick"}`: nothing changed since the last frame.
 *
 * The streamer (`connector/window-stream.swift`) follows the window as it changes. Without it, or when it stops,
 * one capture at a time is taken, silently: `screencapture -x -o -l <window>` raises nothing.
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

interface HostWindow {
  readonly number: number;
  readonly layer: number;
  readonly onscreen: boolean;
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
  "  var info = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionAll, $.kCGNullWindowID))) || [];",
  "  var windows = [];",
  "  for (var j = 0; j < info.length; j++) {",
  "    var w = info[j];",
  "    if (w.kCGWindowOwnerPID !== pid || !w.kCGWindowBounds) continue;",
  "    windows.push({ number: w.kCGWindowNumber, layer: w.kCGWindowLayer, onscreen: !!w.kCGWindowIsOnscreen, alpha: w.kCGWindowAlpha === undefined ? 1 : w.kCGWindowAlpha,",
  "      bounds: { x: w.kCGWindowBounds.X, y: w.kCGWindowBounds.Y, width: w.kCGWindowBounds.Width, height: w.kCGWindowBounds.Height } });",
  "  }",
  "  return JSON.stringify({ running: true, windows: windows });",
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

const windowOf = async (app: string): Promise<HostWindow | "no-app" | "no-window"> => {
  const said = await step("/usr/bin/osascript", ["-l", "JavaScript", "-e", WINDOWS_JXA, app]);
  if (said === undefined) return "no-app";
  const found = JSON.parse(said) as {
    readonly running: boolean;
    readonly windows: ReadonlyArray<HostWindow>;
  };
  return found.running ? (pickWindow(found.windows) ?? "no-window") : "no-app";
};

/** Through the streamer until the asker leaves or it stops; how long it lasted says whether it worked. */
const throughStreamer = (streamer: string, app: string, to: NodeStream.Writable) =>
  new Promise<void>((resolve) => {
    const child = NodeChildProcess.spawn(
      streamer,
      [app, String(STREAMER_FPS), String(LONGEST_SIDE)],
      {
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    child.on("error", () => resolve());
    child.on("close", () => resolve());
    child.stdout.pipe(to, { end: false });
    to.on("close", () => child.kill());
  });

export const streamWindow = async (
  app: string,
  streamer: string | undefined,
  to: NodeStream.Writable,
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
  if (streamer !== undefined) await throughStreamer(streamer, app, to);
  const file = NodePath.join(
    NodeOS.tmpdir(),
    `zerops-mate-window-${process.pid}-${Date.now()}.jpg`,
  );
  let window: HostWindow | "no-app" | "no-window" = "no-app";
  let resolvedAt = 0;
  let failures = 0;
  let said = "";
  let last: Buffer | undefined;
  while (open) {
    if (Date.now() - resolvedAt >= RESOLVE_EVERY_MS) {
      window = await windowOf(app);
      resolvedAt = Date.now();
    }
    if (typeof window === "string") {
      last = undefined;
      say(said === window ? { type: "tick" } : { type: "state", status: window });
      said = window;
      await sleep(RESOLVE_EVERY_MS / 2);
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
      if (refused) said = "no-capture";
    } else {
      failures = 0;
      said = "";
      if (last?.equals(bytes) === true) say({ type: "tick" });
      else say({ type: "frame", mimeType: "image/jpeg", ...size, bounds: window.bounds }, bytes);
      last = bytes;
    }
    await sleep(CAPTURE_EVERY_MS);
  }
};
