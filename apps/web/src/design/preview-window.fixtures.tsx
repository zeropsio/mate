import type { AddressPlace, AppAddress } from "@t3tools/client-runtime/zerops";
import type { ComponentProps } from "react";
import type { PreviewWindowPage } from "~/components/zerops/previewWindow/PreviewWindowPage";

type PreviewWindowProps = ComponentProps<typeof PreviewWindowPage>;

function frameOf(place: AddressPlace): string {
  const page = new URL("./browser-preview.htm?no-inline", import.meta.url);
  page.searchParams.set("site", place);
  return page.href;
}

function address(
  tab: Omit<AppAddress, "answers" | "key" | "kind" | "place" | "url"> & { place: AddressPlace },
): AppAddress {
  return { ...tab, key: tab.host, kind: tab.place, answers: "unknown", url: frameOf(tab.place) };
}

const production = address({
  host: "nextstore.example",
  place: "production",
  tab: "Production v1.4.2",
  line: ["Production", "v1.4.2", "09:20"],
  versionKey: "v1.4.2",
});

const stage = address({
  host: "stage.nextstore.example",
  place: "stage",
  tab: "Stage",
  line: ["Stage", "Polish the checkout", "merged 10:43"],
  versionKey: "23cd1ca",
});

const preview = address({
  host: "preview.nextstore.example",
  place: "preview",
  tab: "Preview · Wren v3",
  line: ["Preview", "Add a guestbook page", "version 3", "accepted 08:15"],
  versionKey: "web:12:3",
});

const otherPreview = address({
  host: "finch.nextstore.example",
  place: "preview",
  tab: "Preview · Finch v1",
  line: ["Preview", "Improve the delivery form", "version 1", "accepted 12:50"],
  versionKey: "web:22:1",
});

const draft = address({
  host: "draft.nextstore.example",
  place: "draft",
  tab: "Draft #8",
  line: ["Draft", "Show delivery estimates", "#8", "temporary"],
  versionKey: "web:8",
});

const mika = { projectId: "nextstore-mika", name: "Mika" };
const workspace: AppAddress = {
  ...address({
    host: "dev.nextstore.example",
    place: "draft",
    tab: "Draft · Mika",
    line: ["Draft", "Mika's working copy", "main"],
    versionKey: undefined,
  }),
  kind: "workspace",
  answers: "serves",
  mate: mika,
};
const emptyPreview: AppAddress = {
  ...address({
    host: "mika.nextstore.example",
    place: "preview",
    tab: "Preview · Mika",
    line: ["Preview", "nothing accepted yet"],
    versionKey: undefined,
  }),
  answers: "empty",
  mate: mika,
};

const three = [preview, stage, production];
const standing = [
  address({
    ...preview,
    host: "working.nextstore.example",
    place: "preview",
    tab: "Preview · Wren",
    line: ["Preview", "Add a guestbook page", "built while working", "not accepted"],
  }),
  address({
    ...preview,
    host: "new.nextstore.example",
    place: "preview",
    tab: "Preview · Finch",
    line: ["Preview", "nothing accepted yet"],
  }),
  address({
    ...preview,
    host: "failed.nextstore.example",
    place: "preview",
    tab: "Preview · Robin",
    line: ["Preview", "did not pass", "11:18"],
  }),
];

export function previewWindowFixtures(Page: typeof PreviewWindowPage) {
  function fixture(
    addresses: PreviewWindowProps["addresses"],
    host?: string,
    read: PreviewWindowProps["read"] = "ready",
  ) {
    const entry: `/${string}` =
      host === undefined ? "/view/nextstore" : `/view/nextstore?at=${host}`;
    const props = {
      groupId: "nextstore",
      groupName: "Nextstore",
      addresses,
      read,
      from: { kind: "application" as const },
    };
    return {
      kind: "evidence" as const,
      props: { children: <Page {...props} /> },
      evidence: { viewer: { user: null, activeOrganization: null } },
      route: { path: "/view/$groupId" as const, entry },
    };
  }

  return {
    preview: fixture(three, preview.host),
    single: fixture([production], production.host),
    production: fixture(three, production.host),
    stage: fixture(three, stage.host),
    draft: fixture([draft, ...three], draft.host),
    "all-places": fixture([draft, preview, otherPreview, stage, production], production.host),
    "preview-standing": fixture(standing),
    "working-copy": fixture([workspace, emptyPreview]),
    "empty-preview": fixture([workspace, emptyPreview], emptyPreview.host),
    "unknown-host": fixture(three, "other.example"),
    reading: fixture([], preview.host, "reading"),
    empty: fixture([]),
    unavailable: fixture([], undefined, "unavailable"),
  };
}
