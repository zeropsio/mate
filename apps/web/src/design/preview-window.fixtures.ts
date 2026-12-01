import type { ComponentProps } from "react";
import type { PreviewWindowPage } from "~/components/zerops/previewWindow/PreviewWindowPage";
import type { PreviewTarget } from "~/components/zerops/previewWindow/previewWindow.logic";

export type PreviewWindowProps = ComponentProps<typeof PreviewWindowPage>;

function frameOf(place: PreviewTarget["place"]): string {
  const page = new URL("./browser-preview.htm?no-inline", import.meta.url);
  page.searchParams.set("site", place);
  return page.href;
}

const production = {
  host: "nextstore.example",
  url: frameOf("production"),
  place: "production",
  name: undefined,
  words: ["Production", "v1.4.2", "09:20"],
  versionKey: "v1.4.2",
} satisfies PreviewTarget;

const stage = {
  host: "stage.nextstore.example",
  url: frameOf("stage"),
  place: "stage",
  name: undefined,
  words: ["Stage", "Polish the checkout", "merged 10:43"],
  versionKey: "23cd1ca",
} satisfies PreviewTarget;

const preview = {
  host: "preview.nextstore.example",
  url: frameOf("preview"),
  place: "preview",
  name: "Wren",
  words: ["Preview", "Add a guestbook page", "version 3", "accepted 08:15"],
  versionKey: "web:12:3",
} satisfies PreviewTarget;

const draft = {
  host: "draft.nextstore.example",
  url: frameOf("draft"),
  place: "draft",
  name: "Finch",
  words: ["Draft", "Show delivery estimates", "#23", "temporary"],
  versionKey: "web:23",
} satisfies PreviewTarget;

const three = [production, stage, preview];
const standing = [
  {
    ...preview,
    host: "working.nextstore.example",
    words: ["Preview", "Add a guestbook page", "built while working", "not accepted"],
  },
  {
    ...preview,
    host: "new.nextstore.example",
    name: "Finch",
    words: ["Preview", "nothing accepted yet"],
  },
  {
    ...preview,
    host: "failed.nextstore.example",
    name: "Robin",
    words: ["Preview", "did not pass", "11:18"],
  },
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
  "preview-standing": fixture(standing),
  "unknown-host": fixture(three, "other.example"),
  reading: fixture([], preview.host, "reading"),
  empty: fixture([]),
  unavailable: fixture([], undefined, "unavailable"),
};
