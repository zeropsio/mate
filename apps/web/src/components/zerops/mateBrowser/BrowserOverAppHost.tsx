import { useLocation } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";

import { appLazy } from "~/lib/appChunks";
import { useBrowserOverApp } from "~/zerops/browserOverApp";

/** The browser's code (`MateBrowser.tsx`) loads on the first address opened over the app. */
const OverApp = appLazy(() =>
  import("./MateBrowser").then((module) => ({ default: module.OverApp })),
);

/**
 * The browser full screen over the app, where a page without a side panel opened an address. It
 * covers the page it was opened over: a press that opens another page (What changed's Draft, its
 * base) ends it.
 */
export function BrowserOverAppHost() {
  const shown = useBrowserOverApp((state) => state.shown);
  const pathname = useLocation({ select: (location) => location.pathname });
  useEffect(() => useBrowserOverApp.getState().close(), [pathname]);
  return shown === null ? null : (
    <Suspense fallback={null}>
      <OverApp key={shown.groupId} shown={shown} />
    </Suspense>
  );
}
