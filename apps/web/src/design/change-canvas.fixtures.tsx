/**
 * A change's pages on the canvas, for `change-canvas.flow.tsx`: the made-up roaster's home page as
 * it stands merged and as change #12 leaves it, both static pages this folder serves; what Juno's
 * browser read of them (`change-canvas.reads.json`, its boxes as `designs.readPage` answered them
 * for these very pages, and their whole pictures) and the lines #12 changes.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { DesignPageElement, EnvironmentId } from "@t3tools/contracts";

import type { ReviewCanvasViewProps } from "~/components/zerops/designs/review/ReviewCanvas";
import type { ReviewPage } from "~/components/zerops/designs/review/reviewPages.logic";
import type { PageAsk, PageReadState } from "~/components/zerops/designs/review/reviewRead.logic";

import { PAGE_READS } from "./change-canvas-reads.fixtures";

const NOW_URL = new URL("./app-page.htm?no-inline", import.meta.url).href;
const CHANGE_URL = new URL("./app-page-changed.htm?no-inline", import.meta.url).href;
const COLOURS_URL = new URL("./app-page-colours.htm?no-inline", import.meta.url).href;
const ignore = () => undefined;
const APP = "hearth";
const NUMBER = 12;
const JUNO = { projectId: "design-juno", name: "Juno" };

const address = (host: string, url: string, extra: Partial<AppAddress>): AppAddress => ({
  key: host,
  host,
  url,
  place: "draft",
  kind: "draft",
  mate: JUNO,
  part: "apppool",
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft #12",
  line: ["Draft", "A calmer home page", "#12"],
  versionKey: undefined,
  ...extra,
});
const merged = address("appstage-a001-3000.prg1.zerops.app", NOW_URL, {
  place: "main",
  kind: "main",
  part: "appstage",
});
export const draft = address("apppool-3-3000.prg1.zerops.app", CHANGE_URL, {
  change: { number: NUMBER, part: "appstage" },
});

export const page = (key: string, name: string, path: string, extra: Partial<ReviewPage> = {}) =>
  ({
    key,
    name,
    path,
    now: { copy: "Merged app", at: { kind: "open", url: NOW_URL, address: merged } },
    change: { copy: "Draft #12", at: { kind: "open", url: CHANGE_URL, address: draft } },
    ...extra,
  }) satisfies ReviewPage;

/** The beans page the change leaves as it was (it stands last: "Same as now"), then the home page. */
/** A change of the home page's colours only: a calmer accent, a cooler grey on every quiet line. */
export const COLOURS_PAGES = [
  page("app", "app", "/", {
    change: { copy: "Draft #12", at: { kind: "open", url: COLOURS_URL, address: draft } },
  }),
];

export const PAGES = [
  page("app:beans", "app · Beans", "/beans", {
    change: { copy: "Draft #12", at: { kind: "open", url: NOW_URL, address: draft } },
  }),
  page("app", "app", "/"),
];

const PICTURES: Readonly<Record<string, string>> = {
  "now:desktop": new URL("./app-page-desktop.jpg", import.meta.url).href,
  "now:phone": new URL("./app-page-phone.jpg", import.meta.url).href,
  "change:desktop": new URL("./app-page-changed-desktop.jpg", import.meta.url).href,
  "change:phone": new URL("./app-page-changed-phone.jpg", import.meta.url).href,
};
const READ: Readonly<
  Record<string, { readonly height: number; readonly elements: ReadonlyArray<DesignPageElement> }>
> = Object.fromEntries(
  Object.entries(PAGE_READS).map(([key, [height, boxes]]) => [
    key,
    {
      height,
      elements: boxes.map(([selector, tag, words, x, y, w, h, look]) => ({
        selector,
        tag,
        words,
        x,
        y,
        w,
        h,
        look,
      })),
    },
  ]),
);

/** The lines #12 changes in its one repository's home page. */
const HOME_PATCH = [
  "diff --git a/src/pages/Home.tsx b/src/pages/Home.tsx",
  "@@ -18,10 +18,9 @@ export function Home() {",
  '       <p className="eyebrow">Roasted on Tuesdays</p>',
  "-      <h1>Small lots from farms we visit every harvest.</h1>",
  "+      <h1>Small lots, roasted the week you order.</h1>",
  '       <p className="lead">',
  "         Three coffees a season, roasted to order and sent the same week.",
  "       </p>",
  '       <div className="actions">',
  '-        <Button variant="solid">Shop this season</Button>',
  '+        <Button variant="solid">Shop the harvest</Button>',
  '         <Button variant="pill">How we buy</Button>',
  '-        <Button variant="pill">Gift a bag</Button>',
].join("\n");

type Reads = "reads" | "signIn" | "older" | "reading";

/** A page's read as Juno answers it: `signIn` sends her to a sign-in, `reading` has her still at it. */
const readOf =
  (as: Reads) =>
  (ask: PageAsk): PageReadState => {
    if (as === "reading") return { kind: "reading" };
    const side = ask.url === CHANGE_URL ? "change" : ask.url === COLOURS_URL ? "colours" : "now";
    const size = ask.width <= 390 ? "phone" : "desktop";
    const read = READ[`${side}:${size}`] ?? { height: 900, elements: [] };
    const at = as === "signIn" ? new URL("/login?next=%2F", ask.url).href : ask.url;
    return {
      kind: "read",
      read: { _tag: "read", at, height: read.height, elements: read.elements },
      picture: ask.whole === true ? (PICTURES[`${side}:${size}`] ?? null) : null,
    };
  };

/**
 * A state's canvas: its pages, whether anybody is there to ask (`alone`: nobody), how Juno reads
 * them (`older`: a Juno from before she read pages) and the pairs shown whole.
 */
export function changeCanvasScene(
  pages: ReadonlyArray<ReviewPage>,
  {
    alone = false,
    reads = "reads",
    whole = [],
  }: {
    readonly alone?: boolean;
    readonly reads?: Reads;
    readonly whole?: ReadonlyArray<string>;
  } = {},
): ReviewCanvasViewProps {
  return {
    appId: APP,
    number: NUMBER,
    title: "A calmer home page",
    mate: alone ? undefined : "Juno",
    mateProjectId: JUNO.projectId,
    reader:
      reads === "older"
        ? { kind: "older" }
        : { kind: "reads", environmentId: "design-juno" as EnvironmentId },
    readOf: readOf(reads),
    lines: { files: [{ path: "src/pages/Home.tsx", patch: HOME_PATCH }], whole: true },
    whole: new Set(whole),
    onWhole: ignore,
    pages,
    onBack: ignore,
    onAsk: ignore,
  };
}
