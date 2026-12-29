/**
 * "Use Mate in another app" on every page (`ConnectAppWindow.tsx`): its code loads the first time
 * it is opened, not with every page, and stays so it closes as it opened.
 */
import { Suspense, useState } from "react";

import { appLazy } from "~/lib/appChunks";

import { useConnectAppWindow } from "./connectApps";

const ConnectAppWindow = appLazy(() =>
  import("./ConnectAppWindow").then((module) => ({ default: module.ConnectAppWindow })),
);

export function ConnectAppHost() {
  const asked = useConnectAppWindow((state) => state.shown !== false);
  const [loaded, setLoaded] = useState(false);
  if (asked && !loaded) setLoaded(true);
  return loaded ? (
    <Suspense fallback={null}>
      <ConnectAppWindow />
    </Suspense>
  ) : null;
}
