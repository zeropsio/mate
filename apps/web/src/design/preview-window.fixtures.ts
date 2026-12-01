import type { ComponentProps } from "react";
import type { PreviewWindowPage } from "~/components/zerops/previewWindow/PreviewWindowPage";
import type { PreviewTarget } from "~/components/zerops/previewWindow/previewWindow.logic";

export type PreviewWindowProps = ComponentProps<typeof PreviewWindowPage>;

function frameOf(place: PreviewTarget["place"]): string {
  const page = new URL("./browser-preview.htm?no-inline", import.meta.url);
  page.searchParams.set("site", place);
  return page.href;
}

function address(tab: Omit<PreviewTarget, "url">): PreviewTarget {
  return { ...tab, url: frameOf(tab.place) };
}

const production = address({
  host: "nextstore.example",
  place: "production",
  label: "Production v1.4.2",
  detail: "Production · v1.4.2 · 09:20",
  versionKey: "v1.4.2",
});

const stage = address({
  host: "stage.nextstore.example",
  place: "stage",
  label: "Stage",
  detail: "Stage · Polish the checkout · merged 10:43",
  versionKey: "23cd1ca",
});

const preview = address({
  host: "preview.nextstore.example",
  place: "preview",
  label: "Preview · Wren v3",
  detail: "Preview · Add a guestbook page · version 3 · accepted 08:15",
  versionKey: "web:12:3",
});

const otherPreview = address({
  host: "finch.nextstore.example",
  place: "preview",
  label: "Preview · Finch v1",
  detail: "Preview · Improve the delivery form · version 1 · accepted 12:50",
  versionKey: "web:22:1",
});

const draft = address({
  host: "draft.nextstore.example",
  place: "draft",
  label: "Draft #8",
  detail: "Draft · Show delivery estimates · #8 · temporary",
  versionKey: "web:8",
});

const three = [production, stage, preview];
const standing = [
  address({
    ...preview,
    host: "working.nextstore.example",
    label: "Preview · Wren",
    detail: "Preview · Add a guestbook page · built while working · not accepted",
  }),
  address({
    ...preview,
    host: "new.nextstore.example",
    label: "Preview · Finch",
    detail: "Preview · nothing accepted yet",
  }),
  address({
    ...preview,
    host: "failed.nextstore.example",
    label: "Preview · Robin",
    detail: "Preview · did not pass · 11:18",
  }),
];

function fixture(
  targets: PreviewWindowProps["targets"],
  host?: string,
  read: PreviewWindowProps["read"] = "ready",
) {
  const entry: `/${string}` = host === undefined ? "/view/nextstore" : `/view/nextstore?at=${host}`;
  return {
    kind: "route" as const,
    props: { groupId: "nextstore", groupName: "Nextstore", targets, read },
    route: { path: "/view/$groupId" as const, entry },
  };
}

export const previewWindowFixtures = {
  preview: fixture(three, preview.host),
  single: fixture([production], production.host),
  production: fixture(three, production.host),
  stage: fixture(three, stage.host),
  draft: fixture([...three, draft], draft.host),
  "all-places": fixture([production, stage, preview, otherPreview, draft]),
  "preview-standing": fixture(standing),
  "unknown-host": fixture(three, "other.example"),
  reading: fixture([], preview.host, "reading"),
  empty: fixture([]),
  unavailable: fixture([], undefined, "unavailable"),
};
