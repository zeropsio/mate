import React from "react";
import ReactDOM from "react-dom/client";
import { createHashHistory, createBrowserHistory } from "@tanstack/react-router";

import "./index.css";

import { configureZeropsGui } from "@t3tools/client-runtime/zerops/gui";

import { isElectron } from "./env";
import { getRouter } from "./router";
import {
  syncDocumentElectronPlatformClasses,
  syncDocumentWindowControlsOverlayClass,
} from "./lib/windowControlsOverlay";
import { AppRoot } from "./AppRoot";
import { keepBootFrame, rememberBootPageOnLeave } from "./zerops/bootFrame";
import { staleChunkRecovery } from "./lib/staleChunk";
import { warmAppChunksAfterSettling } from "./lib/appChunks";
import { appBasePath } from "./basePath";
import { keepChatLinkCode } from "./zerops/chatLinkCode";
import { githubReturn } from "./components/zerops/github/githubReturn";
import { markOpens } from "./zerops/openMarks";
import { preloadChatView } from "./components/ChatViewBoundary";
import { preloadMateStage } from "./components/zerops/MateLinkStageLazy";
import { appShellWorkerMode, startAppShellWorker } from "./appShell/appShellClient";
import { pathToOpen } from "./appShell/bell.logic";
import { isHostedStaticApp } from "./hostedPairing";

// Every Zerops link and the sign-in hand-over go to this build's Zerops app.
configureZeropsGui(import.meta.env.VITE_ZEROPS_APP_URL);

// A chat account link's code leaves the address before anything reads it: signed out, no route runs
// until a sign-in returns to `/chat-link`, which it does without the fragment (`chatLinkCode.ts`).
if (!isElectron && window.location.pathname.replace(/\/+$/u, "") === `${appBasePath()}/chat-link`)
  keepChatLinkCode();

// GitHub's way back (`keep-on-github=`, `connect-seen=`, HQ's `github=`) is read once and leaves the
// address before the router reads it, whether or not a surface that left for GitHub draws again.
if (!isElectron) githubReturn();

// Electron loads the app from a file-backed shell, so hash history avoids path resolution issues.
const history = isElectron ? createHashHistory() : createBrowserHistory();

const router = getRouter(history);
// Each conversation open, timed from here to its painted messages, for HQ's open line.
markOpens(router);

// Once the first frame has painted, load conversation code on every address, the Mate's page every
// menu door passes on its way to a conversation (420 ms on production, Pepa, loaded at the press), and
// the project's Board and settings, which every conversation's pill opens in one press: without their code here the
// press shows an empty pane while it loads (637 ms on production, t1 chat -> Board). The route
// chunks carry no Mate data; their guards and loaders still run only when a person navigates there.
// A dev server serves that code as about 700 modules, one request each: there they load when used.
if (!import.meta.env.DEV)
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      const preload = () => {
        preloadMateStage();
        preloadChatView();
        for (const id of [
          "/_chat",
          "/_chat/draft/$draftId",
          "/_chat/mate/$projectId",
          "/_chat/group/$groupId/board",
          "/_chat/group/$groupId/settings",
        ] as const) {
          void router.loadRouteChunk(router.routesById[id])?.catch(() => undefined);
        }
      };
      if (typeof window.requestIdleCallback === "function")
        window.requestIdleCallback(preload, { timeout: 2_000 });
      else window.setTimeout(preload, 0);
    });
  });

if (isElectron) {
  syncDocumentElectronPlatformClasses(navigator.platform);
  syncDocumentWindowControlsOverlayClass();
}

// A lazy chunk a deploy removed, met outside any route (Vite's preload says so): the new build.
window.addEventListener("vite:preloadError", (event) => {
  staleChunkRecovery.recover(event.payload);
});

// The surfaces of what the person opened load once the page settles (`appChunks.ts`). A desktop
// window's bundle is its own files, never replaced under it. A dev server serves each surface as
// its modules, one request each, on the page's one connection: there a surface loads when opened.
if (!isElectron && !import.meta.env.DEV) warmAppChunksAfterSettling();

// The hosted client's worker keeps its page for offline loads and its chunks for open tabs
// (`appShell/appShellClient.ts`).
startAppShellWorker(
  appShellWorkerMode({
    mode: import.meta.env.VITE_APP_SHELL_WORKER,
    production: import.meta.env.PROD,
    hosted: isHostedStaticApp(),
    basePath: appBasePath(),
    electron: isElectron,
    serviceWorkers: "serviceWorker" in navigator,
  }),
);

// A pressed notification opens its conversation in this page (`appShell/sw.ts`).
if ("serviceWorker" in navigator)
  navigator.serviceWorker.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    const path = pathToOpen(data);
    if (path !== null) router.history.push(path);
  });

const root = document.getElementById("root") as HTMLElement;
// index.html's first frame stands until the app draws into #root.
keepBootFrame(root);
rememberBootPageOnLeave();

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <AppRoot router={router} />
  </React.StrictMode>,
);
