import { expect, it } from "vite-plus/test";

import { pressShown } from "./github/repoPress";

const press = {
  kind: "connect",
  requestId: "r-1",
  target: "krls2020/jouda",
  via: "app",
  appName: "Zerops Mate",
  keptAt: null,
} as const;
const entry = (via: "app" | "token", keptAt = "2026-12-01T08:00:00Z") =>
  ({
    name: "app",
    remote: {
      url: "https://github.com/krls2020/jouda.git",
      via,
      keptAt,
      githubAppId: via === "app" ? 5 : null,
    },
  }) as never;

// witness: apps/web/src/components/zerops/github/repoPress.ts |     ? remote.via === "app" && githubName(remote.url)?.toLowerCase() === press.target.toLowerCase() →     ? githubName(remote.url)?.toLowerCase() === press.target.toLowerCase()
it("MN-APP-PRESS-SHOWN: A connect through the app is shown only by an app remote to that repository, never by a token's remote to the same one; breaks: the sheet says Connected while the repository still pushes with an old token, and the app's connect is never seen to fail (audit 21)", () => {
  expect(pressShown(press, entry("app"))).toBe(true);
  expect(pressShown(press, entry("token"))).toBe(false);
});

// witness: apps/web/src/components/zerops/github/repoPress.ts | !done && Date.parse(remote.keptAt ?? "") → false && Date.parse(remote.keptAt ?? "")
// witness: apps/web/src/components/zerops/github/repoPress.ts | !done && Date.parse(remote.keptAt ?? "") → Date.parse(remote.keptAt ?? "")
it("MN-PRESSAGAIN: Connecting the address the record already showed is done once the record shows a newer connection or the press itself ended well, never by the old record; breaks: a refused reconnect vanishes without a word, since the row already named that repository", () => {
  // One moment, written by two reads of HQ.
  const before = "2026-12-01T08:00:00.5Z";
  const again = { ...press, keptAt: before };
  const token = {
    ...again,
    via: "token",
    target: "https://github.com/krls2020/jouda",
  } as const;
  expect({
    sent: pressShown(again, entry("app", "2026-12-01T08:00:00.500Z")),
    sentToken: pressShown(token, entry("token", before)),
    connected: pressShown(again, entry("app", "2026-12-02T08:00:00Z")),
    endedWell: pressShown(again, entry("app", before), true),
  }).toEqual({ sent: false, sentToken: false, connected: true, endedWell: true });
});
