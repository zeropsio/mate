import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from "electron";
import { DESKTOP_RELEASES } from "@t3tools/shared/desktopReleases";

import { PRODUCTION, type Places } from "./addresses.ts";
import * as Channels from "./channels.ts";
import { followUpdates } from "./update.ts";
import { appWindows, openWindow, prepareSession } from "./window.ts";

/** A build under test may stand over another web and its HQs; the app people have never does. */
const places: Places = app.isPackaged
  ? PRODUCTION
  : {
      web: process.env.MATE_DESKTOP_WEB ?? PRODUCTION.web,
      zeropsHq: process.env.MATE_DESKTOP_ZEROPS_HQ ?? PRODUCTION.zeropsHq,
      mateHq: process.env.MATE_DESKTOP_MATE_HQ ?? PRODUCTION.mateHq,
    };

const front = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

function showApp(): BrowserWindow {
  const window = front() ?? openWindow(places);
  if (window.isMinimized()) window.restore();
  window.show();
  return window;
}

/** Only our own page, in the window itself, is heard. */
const isOurs = ({ senderFrame, sender }: IpcMainEvent | IpcMainInvokeEvent) =>
  senderFrame !== null && senderFrame === sender.mainFrame && senderFrame.origin === places.web;

function hearPage(): void {
  ipcMain.on(Channels.FULLSCREEN, (event) => {
    event.returnValue =
      isOurs(event) && BrowserWindow.fromWebContents(event.sender)?.isFullScreen() === true;
  });
  ipcMain.on(Channels.BADGE, (event, count: unknown) => {
    if (!isOurs(event) || typeof count !== "number") return;
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window !== null) appWindows.report(window, Math.max(0, count));
  });
}

function followOwnUpdates(): void {
  // Only the installed Mac app replaces itself; a build under test may name another source.
  const source = process.env.MATE_DESKTOP_RELEASES ?? DESKTOP_RELEASES;
  const updates = app.isPackaged
    ? followUpdates(source, (version) => {
        for (const window of BrowserWindow.getAllWindows())
          window.webContents.send(Channels.UPDATE_READY, version);
      })
    : null;
  ipcMain.handle(Channels.UPDATE_READY, (event) =>
    isOurs(event) ? (updates?.ready() ?? null) : null,
  );
  ipcMain.on(Channels.UPDATE_RESTART, (event) => {
    if (isOurs(event)) updates?.restart();
  });
}

function drawMenu(): void {
  const zoom = (change: number | null) => () => {
    const contents = front()?.webContents;
    contents?.setZoomLevel(change === null ? 0 : contents.getZoomLevel() + change);
  };
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        {
          label: "Settings…",
          accelerator: "CmdOrCtrl+,",
          click: () => {
            // A window opened for it opens there: its page is not yet listening.
            const window = appWindows.forSettings(BrowserWindow.getFocusedWindow());
            if (window === undefined) return void openWindow(places, `${places.web}/settings`);
            window.show();
            window.webContents.send(Channels.OPEN_SETTINGS);
          },
        },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [{ label: "New Window", click: () => openWindow(places) }, { role: "close" }],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { type: "separator" },
        { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: zoom(null) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+=", click: zoom(0.5) },
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: zoom(-0.5) },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (process.env.MATE_DESKTOP_PROFILE !== undefined && !app.isPackaged)
  app.setPath("userData", process.env.MATE_DESKTOP_PROFILE);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", showApp);
  app.on("activate", showApp);
  // A Mac app stays in the Dock without a window; a listener keeps Electron from quitting it.
  app.on("window-all-closed", () => undefined);
  void app.whenReady().then(() => {
    prepareSession(places);
    hearPage();
    followOwnUpdates();
    drawMenu();
    openWindow(places);
  });
}
