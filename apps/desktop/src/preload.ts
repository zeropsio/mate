import type { DesktopBridge } from "@t3tools/contracts";
import { contextBridge, ipcRenderer, webFrame } from "electron";

import * as Channels from "./channels.ts";

const argument = (name: string) =>
  process.argv.find((value) => value.startsWith(name))?.slice(name.length);

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: unknown, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => void ipcRenderer.removeListener(channel, handler);
}

if (window === window.top && window.location.origin === argument(Channels.WEB_ARGUMENT)) {
  // The one fact the page lays itself out by: the strip over its top edge that holds the window's
  // buttons. They keep their size when the page is zoomed, and a full screen has none.
  let bar = -1;
  let drawn: string | undefined;
  const keepBar = (fullscreen: boolean) => {
    const height = fullscreen ? 0 : Channels.WINDOW_BAR / webFrame.getZoomFactor();
    if (height === bar) return;
    bar = height;
    const last = drawn;
    drawn = webFrame.insertCSS(`:root { --window-bar: ${height}px; }`);
    if (last !== undefined) webFrame.removeInsertedCSS(last);
  };
  let fullscreen = ipcRenderer.sendSync(Channels.FULLSCREEN) === true;
  keepBar(fullscreen);
  listen<boolean>(Channels.FULLSCREEN, (value) => keepBar((fullscreen = value)));
  window.addEventListener("resize", () => keepBar(fullscreen));

  contextBridge.exposeInMainWorld("desktopBridge", {
    version: argument(Channels.VERSION_ARGUMENT) ?? "",
    onOpenSettings: (listener) => listen(Channels.OPEN_SETTINGS, listener),
    setBadge: (count) => ipcRenderer.send(Channels.BADGE, count),
    readyUpdate: () => ipcRenderer.invoke(Channels.UPDATE_READY),
    onUpdateReady: (listener) => listen(Channels.UPDATE_READY, listener),
    restartToUpdate: () => ipcRenderer.send(Channels.UPDATE_RESTART),
  } satisfies DesktopBridge);
}
