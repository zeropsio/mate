import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { expect, it } from "vite-plus/test";

import { liveAt, typedPlace } from "./livePage.logic";

const JUNO = { projectId: "p-juno", name: "Juno" };
const FINCH = { projectId: "p-finch", name: "Finch" };

const address = (
  host: string,
  fields: Partial<AppAddress> & Pick<AppAddress, "kind" | "place">,
): AppAddress => ({
  key: host,
  host,
  url: `https://${host}`,
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: host,
  line: [],
  versionKey: undefined,
  ...fields,
});

const stage = address("appstage.example", { kind: "stage", place: "stage", part: "appstage" });
const merged = address("appstage-juno.example", {
  kind: "main",
  place: "main",
  part: "appstage",
  mate: JUNO,
});
const dev = address("appdev-juno.example", {
  kind: "dev",
  place: "draft",
  part: "appdev",
  mate: JUNO,
});
const ownDraft = address("apppool-4.example", {
  kind: "draft",
  place: "draft",
  part: "apppool",
  mate: JUNO,
  change: { number: 4, part: "appstage" },
});
const colleaguesDraft = address("apppool-9.example", {
  kind: "draft",
  place: "draft",
  part: "apppool",
  mate: FINCH,
  change: { number: 9, part: "appstage" },
});

const shown = (addresses: ReadonlyArray<AppAddress>, draftHost?: string) => {
  const at = liveAt(
    addresses,
    {
      kind: "conversation",
      mateProjectId: JUNO.projectId,
      ...(draftHost === undefined ? {} : { draftHost }),
    },
    "app",
    "/menu",
  );
  return at.kind === "open" ? at.url : at.kind;
};

// witness: apps/web/src/components/zerops/designs/app/livePage.logic.ts | if (own && address.kind === "draft") return 1; → if (own && address.kind === "draft") return 6;
it("DA-COPY: A design's live page shows its service at the copy the conversation works in: its own Draft first, then its Mate's dev copy, then its Mate's merged app, then Stage, never a colleague's Draft, at the page's own path; breaks: the page shows the merged app while the person's Draft changes it, or a colleague's work", () => {
  expect(shown([stage, merged, dev, ownDraft, colleaguesDraft])).toBe(
    "https://apppool-4.example/menu",
  );
  expect(shown([stage, merged, dev, colleaguesDraft])).toBe("https://appdev-juno.example/menu");
  expect(shown([stage, merged, colleaguesDraft])).toBe("https://appstage-juno.example/menu");
  expect(shown([stage, colleaguesDraft])).toBe("https://appstage.example/menu");
  expect(shown([colleaguesDraft])).toBe("none");
});

// witness: apps/web/src/components/zerops/designs/app/livePage.logic.ts | const typed = text.trim().replace(/^\/+(?=https?:\/\/|www\.)/iu, ""); → const typed = text.trim();
it("DA-TYPED-ADDRESS: An address typed or pasted after the field's own slash is that site's page, while a slash and a path stay a page of the app; breaks: https://example.com typed after the \"/\" asks the app for /https://example.com and shows Cannot GET", () => {
  const app = "https://appstage.example";
  const at = `${app}/`;
  expect(typedPlace("/https://example.com", at, app)).toEqual({
    kind: "web",
    url: "https://example.com/",
  });
  expect(typedPlace("//www.example.com/a", at, app)).toEqual({
    kind: "web",
    url: "https://www.example.com/a",
  });
  expect(typedPlace("example.com", at, app)).toEqual({ kind: "web", url: "https://example.com/" });
  expect(typedPlace("/pricing", at, app)).toEqual({ kind: "path", path: "/pricing" });
  expect(typedPlace("/page.html", at, app)).toEqual({ kind: "path", path: "/page.html" });
});
