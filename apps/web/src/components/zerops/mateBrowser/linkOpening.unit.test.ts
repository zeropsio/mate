import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { expect, it } from "vite-plus/test";

import { browserView } from "./mateBrowser.logic";
import { linkOpening } from "./linkOpening";

const acquiredAt = "2026-12-17T10:00:00Z";
const draft: AppAddress = {
  key: "apppool-9abc.sprig.example",
  host: "apppool-9abc.sprig.example",
  url: "https://apppool-9abc.sprig.example",
  kind: "draft",
  place: "draft",
  change: { number: 8, acquiredAt },
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft #8",
  line: ["Draft", "A contact page", "#8", "temporary"],
  versionKey: undefined,
};
const production: AppAddress = {
  key: "sprig.example",
  host: "sprig.example",
  url: "https://sprig.example",
  place: "production",
  kind: "production",
  environmentId: "sprig-production",
  frontDoor: true,
  state: "live",
  answers: "unknown",
  open: true,
  listed: true,
  tab: "Live v1.8.0",
  line: ["Live", "v1.8.0"],
  versionKey: "v1.8.0",
};
const addresses = [draft, production];
const page = "/admin?view=orders#today";

// witness: apps/web/src/components/zerops/mateBrowser/linkOpening.ts | return { kind: "browser", place, url, ...(copy === undefined ? {} : { copy }) }; → return { kind: "browser", place, url: place.url, ...(copy === undefined ? {} : { copy }) };
it("MB-DRAFTPATH: A chat link to a page of a Draft opens the one browser at that page, its query and fragment kept, naming the copy it served; breaks: the Draft opens at its root, or in a pane of its own", () => {
  expect(linkOpening(addresses, `${draft.url}${page}`)).toEqual({
    kind: "browser",
    place: draft,
    url: `${draft.url}${page}`,
    copy: { number: 8, acquiredAt },
  });
});

// witness: apps/web/src/components/zerops/mateBrowser/linkOpening.ts | if (!browserShows(addresses, url)) return { kind: "new-tab", place, url }; → if (!browserShows(addresses, url)) return { kind: "new-tab", place, url: place.url };
it("MB-PRODTAB: A chat link to a page of Production opens a new tab at that page, never the browser beside the chat; a link to no address of the application is an ordinary link; breaks: Production opens framed, or at its root", () => {
  expect(linkOpening(addresses, `${production.url}${page}`)).toEqual({
    kind: "new-tab",
    place: production,
    url: `${production.url}${page}`,
  });
  expect(linkOpening(addresses, `https://elsewhere.example${page}`)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts |     (explicit === undefined || !servesCopy(explicit, copy)) →     explicit === undefined
it("MB-COPYFOLLOW: The browser opened on a Draft's copy shows it while its host serves that copy; once the host serves another change, the same change anew, or nothing, it follows the Draft to where its part runs now, or, with nothing of it to show, keeps the Draft and says where it went; breaks: a tab opened on #8 shows #9's Draft or the pool's dev copy after the host is leased again", () => {
  const copy = { number: 8, acquiredAt, part: "appstage" };
  const application = { kind: "application" } as const;
  expect(browserView([draft], draft.url, "ready", application, copy)).toEqual({
    kind: "target",
    target: draft,
  });
  const preview: AppAddress = {
    ...draft,
    key: "appc8.sprig.example",
    host: "appc8.sprig.example",
    url: "https://appc8.sprig.example",
    kind: "preview",
    place: "preview",
    change: { number: 8 },
    tab: "In review #8",
  };
  const follow = { kind: "runs", url: preview.url } as const;
  const nine = { ...draft, change: { number: 9, acquiredAt: "2026-12-17T11:00:00Z" } };
  const anew = { ...draft, change: { number: 8, acquiredAt: "2026-12-17T11:00:00Z" } };
  for (const now of [[nine, preview], [anew, preview], [preview]])
    expect(browserView(now, draft.url, "ready", application, copy, follow)).toEqual({
      kind: "target",
      target: preview,
      followed: true,
    });
  expect(browserView([nine], draft.url, "ready", application, copy, { kind: "checking" })).toEqual({
    kind: "draft-away",
    number: 8,
    where: "checking",
  });
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | if ((address.kind !== "draft" && address.kind !== "preview") || address.change === undefined) → if (address.kind !== "draft" || address.change === undefined)
it("MB-PREVIEWCOPY: A tile or chat link to a Draft's Preview opens the browser on that Draft's copy, as one to its dev copy does, so once the change merged and its Preview ended the tab follows the Draft to its Mate's main preview; breaks: a tab opened on the Preview after its check passed reads Nothing runs at its host once the Draft merged", () => {
  const preview: AppAddress = {
    ...draft,
    key: "appc8.sprig.example",
    host: "appc8.sprig.example",
    url: "https://appc8.sprig.example",
    kind: "preview",
    place: "preview",
    change: { number: 8, part: "appstage" },
    tab: "In review #8",
  };
  const main: AppAddress = {
    key: "appstage.sprig.example",
    host: "appstage.sprig.example",
    url: "https://appstage.sprig.example",
    kind: "main",
    place: "main",
    state: "live",
    answers: "serves",
    open: true,
    listed: true,
    tab: "Merged app",
    line: ["Merged app"],
    versionKey: undefined,
  };
  const opening = linkOpening([preview, main], `${preview.url}${page}`);
  expect(opening).toMatchObject({ kind: "browser", copy: { number: 8, part: "appstage" } });
  const copy = opening?.kind === "browser" ? opening.copy : undefined;
  const merged = { kind: "runs", url: main.url } as const;
  expect(browserView([main], preview.url, "ready", { kind: "application" }, copy, merged)).toEqual({
    kind: "target",
    target: main,
    followed: true,
  });
});
