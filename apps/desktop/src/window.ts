// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off -- a plain Electron shell, no Effect runtime.
/**
 * The app's window over our web, and the sign-in's windows. The web runs as it does in a browser;
 * what a browser gives it and a bare Electron window does not is here.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  net,
  screen,
  session,
  shell,
  systemPreferences,
  type MenuItemConstructorOptions,
  type Rectangle,
  type WebContents,
  nativeTheme,
} from "electron";

import {
  doorOfNavigation,
  doorOfNewWindow,
  doorOfSignIn,
  mayUse,
  type Places,
} from "./addresses.ts";
import { windowBadge } from "./windowBadge.ts";
import * as Channels from "./channels.ts";

/** The window's buttons stand in their strip (`Channels.WINDOW_BAR`), over the menu's rail. */
const BUTTONS_AT = { x: 11, y: Channels.WINDOW_BAR / 2 - 7 };
const CRASH_RELOADS = 3;
const CRASH_WINDOW_MS = 60_000;
const OFFLINE_RETRY_MS = 5_000;
const SHOW_AT_LATEST_MS = 1_500;
/** What a browser tells a page that Back brings again as it was left. */
const BACK_ON_PAGE = `window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))`;

interface Kept {
  readonly bounds?: Rectangle;
  readonly maximized?: boolean;
  readonly background?: string;
}

const keptPath = () => NodePath.join(app.getPath("userData"), "window.json");

function readKept(): Kept {
  try {
    return JSON.parse(NodeFS.readFileSync(keptPath(), "utf8")) as Kept;
  } catch {
    return {};
  }
}

function keep(change: Kept): void {
  try {
    NodeFS.writeFileSync(keptPath(), JSON.stringify({ ...readKept(), ...change }));
  } catch {
    // A profile that cannot be written: the next start opens at the default size.
  }
}

/** The size and place the window was left at, where a screen still shows it. */
function keptBounds(
  bounds: Rectangle | undefined,
): Partial<Rectangle> & Pick<Rectangle, "width" | "height"> {
  const shown =
    bounds !== undefined &&
    screen.getAllDisplays().some(({ workArea }) => {
      const x = bounds.x + bounds.width / 2;
      return (
        x > workArea.x &&
        x < workArea.x + workArea.width &&
        bounds.y >= workArea.y &&
        bounds.y < workArea.y + workArea.height - Channels.WINDOW_BAR
      );
    });
  return shown && bounds !== undefined ? bounds : { width: 1280, height: 860 };
}

export function openInBrowser(address: string): void {
  void shell.openExternal(address).catch(() => undefined);
}

export const appWindows = windowBadge<BrowserWindow>((count) => {
  app.dock?.setBadge(count > 99 ? "99+" : count > 0 ? String(count) : "");
});

/** The menu a browser opens on a right press where the page draws none of its own. */
function offerContextMenu(contents: WebContents): void {
  contents.on("context-menu", (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];
    if (params.misspelledWord !== "") {
      items.push(
        ...params.dictionarySuggestions.slice(0, 5).map((word) => ({
          label: word,
          click: () => contents.replaceMisspelling(word),
        })),
        { type: "separator" },
      );
    }
    if (params.mediaType === "image")
      items.push({
        label: "Copy Image",
        click: () => contents.copyImageAt(params.x, params.y),
      });
    if (params.isEditable) items.push({ role: "cut", enabled: params.editFlags.canCut });
    if (params.isEditable || params.selectionText !== "")
      items.push({ role: "copy", enabled: params.editFlags.canCopy });
    if (params.isEditable)
      items.push({ role: "paste", enabled: params.editFlags.canPaste }, { role: "selectAll" });
    if (items.length > 0) Menu.buildFromTemplate(items).popup();
  });
}

/** A page that has unsaved work asks before it is left, as in a browser. */
function askBeforeLeaving(window: BrowserWindow): void {
  window.webContents.on("will-prevent-unload", (event) => {
    const answer = dialog.showMessageBoxSync(window, {
      message: "Leave this page?",
      detail: "Changes you made may not be saved.",
      buttons: ["Leave", "Stay"],
      defaultId: 0,
      cancelId: 1,
    });
    if (answer === 0) event.preventDefault();
  });
}

/** What the pages in the app may use, and where their downloads go. Called once, at start. */
export function prepareSession({ web }: Places): void {
  const current = session.defaultSession;
  current.setPermissionRequestHandler((_contents, permission, answer, details) => {
    const media = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
    const origin =
      ("securityOrigin" in details ? details.securityOrigin : undefined) ?? details.requestingUrl;
    if (!mayUse({ permission, origin, web, media })) return answer(false);
    if (permission !== "media") return answer(true);
    void systemPreferences.askForMediaAccess("microphone").then(answer, () => answer(false));
  });
  current.setPermissionCheckHandler((_contents, permission, origin, details) =>
    mayUse({
      permission,
      origin,
      web,
      media: details.mediaType === undefined ? [] : [details.mediaType],
    }),
  );
  current.on("will-download", (_event, item, contents) => {
    // A window opened for a file that downloads never gets a page: it closes, as a browser's tab.
    const holder = contents === null ? null : BrowserWindow.fromWebContents(contents);
    if (holder !== null && ["", "about:blank"].includes(contents.getURL()))
      setImmediate(() => holder.close());
    const folder = app.getPath("downloads");
    const { name, ext } = NodePath.parse(NodePath.basename(item.getFilename()));
    let path = NodePath.join(folder, `${name}${ext}`);
    for (let copy = 1; NodeFS.existsSync(path); copy += 1)
      path = NodePath.join(folder, `${name} (${copy})${ext}`);
    item.setSavePath(path);
    item.once("done", (_done, state) => {
      if (state === "completed") app.dock?.downloadFinished(path);
    });
  });
}

/**
 * A window for signing in, which hands the way back to the window it was opened for. A trip that
 * window's page left on holds that window until it ends: nothing written there can be lost to the
 * page the trip comes back to. A trip nobody finished gives the page back as it was.
 */
function guardSignIn(
  child: BrowserWindow,
  opener: BrowserWindow,
  places: Places,
  { trip }: { readonly trip: boolean },
): void {
  let back = false;
  // Not setEnabled: macOS dims a window with everything that stands over it, the trip too.
  const refuse = (event: { preventDefault: () => void }) => event.preventDefault();
  const backToTrip = () => setImmediate(() => child.isDestroyed() || child.focus());
  if (trip) {
    opener.webContents.on("before-mouse-event", refuse);
    opener.webContents.on("before-input-event", refuse);
    opener.on("focus", backToTrip);
  }
  child.on("closed", () => {
    if (!trip || opener.isDestroyed()) return;
    opener.webContents.off("before-mouse-event", refuse);
    opener.webContents.off("before-input-event", refuse);
    opener.off("focus", backToTrip);
    if (!back) void opener.webContents.executeJavaScript(BACK_ON_PAGE).catch(() => undefined);
  });
  child.setMenuBarVisibility(false);
  offerContextMenu(child.webContents);
  const steer = (event: { preventDefault: () => void }, address: string) => {
    const door = doorOfSignIn(address, places);
    if (door === "sign-in") return;
    event.preventDefault();
    if (door === "browser") openInBrowser(address);
    if (door !== "app") return;
    back = true;
    if (!opener.isDestroyed()) {
      void opener.loadURL(address).catch(() => undefined);
      opener.show();
    }
    child.close();
  };
  child.webContents.on("will-navigate", (event) => {
    if (event.isMainFrame) steer(event, event.url);
  });
  child.webContents.on("will-redirect", (event) => {
    if (event.isMainFrame) steer(event, event.url);
  });
  child.webContents.setWindowOpenHandler(({ url }) => {
    if (doorOfSignIn(url, places) === "browser" || doorOfSignIn(url, places) === "sign-in")
      openInBrowser(url);
    return { action: "deny" };
  });
}

const signInOptions = (opener: BrowserWindow) => ({
  width: 520,
  height: 760,
  parent: opener,
  // Over a full-screen window it floats; able to fill the screen, it would open a space of its own.
  fullscreenable: false,
  title: "Sign in",
  webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
});

/**
 * A window a page opened empty, to point at an address it does not have yet: it stays unseen, and
 * its first address opens where that address belongs. A page that draws into it instead names it.
 */
function placeFirstAddress(child: BrowserWindow, opener: BrowserWindow, places: Places): void {
  child.webContents.on("page-title-updated", () => child.show());
  child.webContents.on("did-navigate", (_event, reached) => {
    if (reached !== "about:blank") child.show();
  });
  opener.once("closed", () => {
    if (!child.isDestroyed() && !child.isVisible()) child.close();
  });
  child.webContents.on("will-navigate", (event) => {
    const door = doorOfNewWindow(event.url, places);
    if (door === "app") return;
    event.preventDefault();
    if (door !== "nowhere") openInBrowser(event.url);
    child.close();
  });
}

export function openWindow(places: Places, address = `${places.web}/`): BrowserWindow {
  const first = BrowserWindow.getAllWindows().length === 0;
  const kept = readKept();
  const { width, height, x, y } = keptBounds(kept.bounds);
  const window = new BrowserWindow({
    width,
    height,
    // A second window stands beside the first, not on top of it.
    ...(first && x !== undefined && y !== undefined ? { x, y } : {}),
    minWidth: 390,
    minHeight: 560,
    show: false,
    title: app.name,
    backgroundColor: kept.background ?? (nativeTheme.shouldUseDarkColors ? "#161616" : "#ffffff"),
    disableAutoHideCursor: true,
    titleBarStyle: "hidden",
    trafficLightPosition: BUTTONS_AT,
    webPreferences: {
      preload: NodePath.join(__dirname, "preload.cjs"),
      additionalArguments: [
        `${Channels.WEB_ARGUMENT}${places.web}`,
        `${Channels.VERSION_ARGUMENT}${app.getVersion()}`,
      ],
      // Unseen until its first paint, which a throttled page would put off.
      backgroundThrottling: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  appWindows.open(window);
  window.on("focus", () => appWindows.focus(window));
  if (first && kept.maximized === true) window.maximize();
  const contents = window.webContents;

  const present = () => {
    // Once: a page that comes after its window must not take the front from another app.
    clearTimeout(late);
    window.off("ready-to-show", present);
    if (window.isDestroyed()) return;
    contents.setBackgroundThrottling(true);
    window.show();
  };
  // A page that is slow to come may not leave the person with no window at all.
  const late = setTimeout(present, SHOW_AT_LATEST_MS);
  window.once("ready-to-show", present);
  window.on("close", () => {
    keep({ bounds: window.getNormalBounds(), maximized: window.isMaximized() });
  });
  // The page names its colour for a phone's status bar: the next start opens in it.
  contents.on("did-change-theme-color", (_event, color) => {
    if (color !== null) keep({ background: color });
  });
  window.on("enter-full-screen", () => contents.send(Channels.FULLSCREEN, true));
  window.on("leave-full-screen", () => contents.send(Channels.FULLSCREEN, false));
  offerContextMenu(contents);
  askBeforeLeaving(window);

  contents.setWindowOpenHandler(({ url, postBody }) => {
    if (url === "" || url === "about:blank")
      return { action: "allow", overrideBrowserWindowOptions: { show: false } };
    // A form sent to GitHub (a new GitHub App) is a trip like the ones made in place.
    const door = postBody ? doorOfNavigation(url, places) : doorOfNewWindow(url, places);
    if (door === "sign-in")
      return { action: "allow", overrideBrowserWindowOptions: signInOptions(window) };
    if (door === "app") openWindow(places, url);
    if (door === "browser") openInBrowser(url);
    return { action: "deny" };
  });
  contents.on("did-create-window", (child, { url, postBody }) => {
    if (url === "" || url === "about:blank") placeFirstAddress(child, window, places);
    else guardSignIn(child, window, places, { trip: Boolean(postBody) });
  });
  contents.on("will-navigate", (event) => {
    if (!event.isMainFrame) return;
    const door = doorOfNavigation(event.url, places);
    if (door === "app") return;
    event.preventDefault();
    if (door === "browser") openInBrowser(event.url);
    if (door !== "sign-in") return;
    const child = new BrowserWindow(signInOptions(window));
    guardSignIn(child, window, places, { trip: true });
    void child.loadURL(event.url).catch(() => undefined);
  });

  // Without our web there is a page that says so and tries again by itself.
  let wanted = address;
  let retry: NodeJS.Timeout | undefined;
  const load = () => {
    clearInterval(retry);
    void window.loadURL(wanted).catch(() => undefined);
  };
  const sayOffline = (address: string) => {
    wanted = address;
    void window.loadFile(NodePath.join(__dirname, "../offline.html")).catch(() => undefined);
    clearInterval(retry);
    retry = setInterval(() => {
      void net.fetch(`${places.web}/`, { method: "HEAD" }).then(
        (answer) => {
          if (answer.ok && !window.isDestroyed()) load();
        },
        () => undefined,
      );
    }, OFFLINE_RETRY_MS);
  };
  contents.on("did-fail-load", (_event, code, _words, failed, isMainFrame) => {
    // -3: the page was left for another before it came.
    if (isMainFrame && code !== -3 && failed.startsWith(places.web)) sayOffline(failed);
  });
  contents.on("did-navigate", (_event, reached, code) => {
    // While our web is away the last count stands.
    if (code >= 500 && reached.startsWith(places.web)) return sayOffline(reached);
    if (reached.startsWith("file:")) return;
    appWindows.report(window, 0);
    if (reached.startsWith(places.web)) clearInterval(retry);
  });
  let crashes: number[] = [];
  contents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit" || reason === "killed") return;
    crashes = crashes.filter((at) => Date.now() - at < CRASH_WINDOW_MS);
    if (crashes.length >= CRASH_RELOADS) return sayOffline(`${places.web}/`);
    crashes.push(Date.now());
    contents.reload();
  });
  window.on("closed", () => {
    appWindows.close(window);
    clearInterval(retry);
  });

  load();
  return window;
}
