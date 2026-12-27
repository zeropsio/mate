import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { mirrorRemote } from "./mirror/mirrorAsk.logic.ts";

// witness: apps/web/src/components/zerops/mirror/mirrorAsk.logic.ts | hqMirrors(remote) ? remote.url : null → remote?.url ?? null
it("MN-MIRROR-CONNECTED: An ask to connect a repository to GitHub is answered only by a remote HQ keeps in step, through a working app; breaks: the agent hears the person connected it for a repository a token reaches or an app no longer does", () => {
  const url = "https://github.com/acme/shop.git";
  const answered = (remote: object | null) =>
    mirrorRemote("shop", [{ name: "shop", remote } as unknown as RepoListEntry]);
  expect({
    app: answered({ url, via: "app", invalidSince: null }),
    stopped: answered({ url, via: "app", invalidSince: "2026-12-20T10:00:00Z" }),
    token: answered({ url, via: "token", invalidSince: null }),
    none: answered(null),
  }).toEqual({ app: url, stopped: null, token: null, none: null });
});
