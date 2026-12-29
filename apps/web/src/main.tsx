import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserHistory } from "@tanstack/react-router";

import "./index.css";

import { openTiming } from "@t3tools/client-runtime/zerops/openTiming";
import { configureZeropsGui } from "@t3tools/client-runtime/zerops/gui";

import { isElectron } from "./env";
import { getRouter } from "./router";
import {
  syncDocumentElectronPlatformClasses,
  syncDocumentWindowControlsOverlayClass,
} from "./lib/windowControlsOverlay";
import { AppRoot } from "./AppRoot";
import { keepBootFrame, rememberBootPageOnLeave } from "./zerops/bootFrame";
import { appBasePath } from "./basePath";
import { followArrowKeys } from "./lib/arrowKeys";
import { backClosesLayer } from "./lib/backClosesLayer";
import { followPhoneKeyboard } from "./lib/phoneKeyboard";
import { keepChatLinkCode } from "./zerops/chatLinkCode";
import { githubReturn } from "./components/zerops/github/githubReturn";
import { takeSightSwitch } from "./zerops/voice/call/callSight";
import { markOpens } from "./zerops/openMarks";
import { fetchCodeInOrder } from "./firstScreenCode";
import { hearBrowserErrors, hearCaughtRender } from "./zerops/browserErrors";
import { appShellWorkerMode, startAppShellWorker } from "./appShell/appShellClient";
import { followShellPresses, hearWorker } from "./appShell/notificationPress";
import { isHostedStaticApp } from "./hostedPairing";
import { quietWhileOpen } from "./threadNotifications";

// Every Zerops link and the sign-in hand-over go to this build's Zerops app.
configureZeropsGui(import.meta.env.VITE_ZEROPS_APP_URL);

// A chat account link's code leaves the address before anything reads it: signed out, no route runs
// until a sign-in returns to `/chat-link`, which it does without the fragment (`chatLinkCode.ts`).
if (window.location.pathname.replace(/\/+$/u, "") === `${appBasePath()}/chat-link`)
  keepChatLinkCode();

// GitHub's way back (`keep-on-github=`, `connect-seen=`, HQ's `github=`) is read once and leaves the
// address before the router reads it, whether or not a surface that left for GitHub draws again.
githubReturn();

// The try of a call that sees a shared window (`call-sees=`) is kept in this browser alone.
takeSightSwitch();

const history = backClosesLayer(createBrowserHistory);
const router = getRouter(history);
// What breaks from here on is told to HQ's log, with nothing of what a person wrote.
hearBrowserErrors(() => router.state.matches.at(-1)?.routeId);
// Each opening of a page, timed to the first paint of its words, for HQ's open line.
markOpens(router);

// A dev server serves code as its modules, one request each, on the page's one connection: there it
// loads when used.
if (!import.meta.env.DEV) fetchCodeInOrder(router);

if (isElectron) {
  syncDocumentElectronPlatformClasses(navigator.platform);
  syncDocumentWindowControlsOverlayClass();
}

// The hosted client's worker keeps its page for offline loads and its chunks for open tabs
// (`appShell/appShellClient.ts`).
startAppShellWorker(
  appShellWorkerMode({
    mode: import.meta.env.VITE_APP_SHELL_WORKER,
    production: import.meta.env.PROD,
    hosted: isHostedStaticApp(),
    basePath: appBasePath(),
    serviceWorkers: "serviceWorker" in navigator,
  }),
);

const openPath = (path: string) => router.history.push(path);
// A pressed notification opens what it speaks of in this page (`appShell/sw.ts`).
if ("serviceWorker" in navigator)
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<unknown>) =>
    hearWorker(event, openPath),
  );
followShellPresses(openPath, quietWhileOpen);

followPhoneKeyboard();
followArrowKeys();

const root = document.getElementById("root") as HTMLElement;
// index.html's first frame stands until the app draws into #root.
keepBootFrame(root);
rememberBootPageOnLeave();

openTiming.mark({ kind: "draw" });
ReactDOM.createRoot(root, { onCaughtError: hearCaughtRender }).render(
  <React.StrictMode>
    <AppRoot router={router} />
  </React.StrictMode>,
);
