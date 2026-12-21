import { expect, it } from "vite-plus/test";

import { pressShown } from "./github/repoPress";

const press = {
  kind: "connect",
  requestId: "r-1",
  target: "krls2020/jouda",
  via: "app",
  appName: "Zerops Mate",
} as const;
const entry = (via: "app" | "token") =>
  ({
    name: "app",
    remote: {
      url: "https://github.com/krls2020/jouda.git",
      via,
      githubAppId: via === "app" ? 5 : null,
    },
  }) as never;

// witness: apps/web/src/components/zerops/github/repoPress.ts |     ? remote.via === "app" && githubName(remote.url)?.toLowerCase() === press.target.toLowerCase() →     ? githubName(remote.url)?.toLowerCase() === press.target.toLowerCase()
it("MN-APP-PRESS-SHOWN: A connect through the app is shown only by an app remote to that repository, never by a token's remote to the same one; breaks: the sheet says Connected while the repository still pushes with an old token, and the app's connect is never seen to fail (audit 21)", () => {
  expect(pressShown(press, entry("app"))).toBe(true);
  expect(pressShown(press, entry("token"))).toBe(false);
});
