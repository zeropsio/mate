/** The work sheet's made-up work: the Drafts and changes its steps draw, and their sheets. */
import {
  CHANGE_SHEET_KIT,
  changeSheetKit,
  KIT_HEAD as HEAD,
  KIT_LINK,
  type ChangeSheetKitState,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import {
  reviewFiles,
  type KitReviewFiles,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ReactElement } from "react";

import type { ChangeReviewViewProps } from "~/components/zerops/review/ZeropsChangeReview";
import type { ReviewFaceProps } from "~/components/zerops/review/ZeropsReviewSurface";

import { KitChangeSheet } from "./review.fixtures";
import { minutesAgo } from "./time.fixtures";

const noop = () => {};

export const SHEET_LARK = { tint: "violet", shape: "gem", state: "idle" } as const;

/** Sol's merged change #20, which GitHub mirrors as PR #386. */
export const SHEET_MERGED = {
  title: "Show the newest reviews first",
  brief: "List a plant's reviews newest first, so a shopper sees what people say about it now.",
  mate: { projectId: "p-sol", name: "Sol" },
  createdAt: minutesAgo(3 * 24 * 60),
  startedAt: minutesAgo(2 * 24 * 60),
  endedAt: minutesAgo(26 * 60),
  change: { repo: "shop", number: 20 },
  pullRequest: { number: 386, url: "https://github.com/example-shop/shop/pull/386" },
  result:
    "Reviews are listed newest first on every plant's page, and the order holds as more load.",
} satisfies Partial<HqAppTask>;

export const SHEET_CREW: ProcessCrew = {
  name: "Feature crew",
  lead: { id: "nell", name: "Nell", tint: "olive" },
  builders: [
    { id: "theo", name: "Theo", tint: "sky" },
    { id: "pax", name: "Pax", tint: "coral" },
    { id: "edda", name: "Edda", tint: "amber" },
  ],
};

/** A sheet step's own work: its title, words, number, Mate, files with their diffs and check. */
export interface SheetWork {
  readonly title: string;
  readonly body: string;
  readonly number: number;
  readonly mateName: string;
  readonly files: KitReviewFiles;
  readonly build: HqChange["previewBuild"];
  /** How many versions it has had accepted; none, no Versions fold. */
  readonly versions?: number | undefined;
  /** Opened from its card's Description press (P4). */
  readonly openFold?: "what-changed" | undefined;
  /** The task it is for, as HQ names it on the change. */
  readonly task?: HqChange["task"];
}

/** A change's Accept build of its previews, passed: built, then deployed (P4). */
function sheetBuild(number: number, parts: ReadonlyArray<string>): HqChange["previewBuild"] {
  return {
    id: `accept-${String(number)}`,
    number,
    repos: [{ repo: KIT_LINK.repo, head: HEAD }],
    origin: "accept",
    state: "passed",
    steps: parts.flatMap((part) => [
      { part, phase: "build" as const, state: "passed" as const },
      { part, phase: "deploy" as const, state: "passed" as const },
    ]),
    at: minutesAgo(3),
  };
}

const FOOTER_DIFF = [
  "diff --git a/web/src/layout/Footer.tsx b/web/src/layout/Footer.tsx",
  "--- a/web/src/layout/Footer.tsx",
  "+++ b/web/src/layout/Footer.tsx",
  "@@ -8,14 +8,22 @@ export function Footer() {",
  "   return (",
  '     <footer className="site-footer">',
  '-      <a href="/press">Press</a>',
  '-      <a href="/careers">Careers</a>',
  '+      <FooterGroup title="Shop" links={SHOP_LINKS} />',
  '+      <FooterGroup title="Help" links={HELP_LINKS} />',
  '+      <FooterGroup title="About" links={ABOUT_LINKS} />',
  "     </footer>",
  "diff --git a/web/src/layout/footer.css b/web/src/layout/footer.css",
  "--- a/web/src/layout/footer.css",
  "+++ b/web/src/layout/footer.css",
  "@@ -1,4 +1,4 @@",
  "-.site-footer a { margin: 0 8px; }",
  "+.site-footer { display: grid; grid-template-columns: repeat(3, 1fr); }",
].join("\n");

/** Lark's Draft #11 for a chat request: the footer tidied (P4). */
export const FOOTER_WORK: SheetWork = {
  title: "Tidy the footer links",
  body: "The footer has three groups now; four dead links are gone. Dead links: Press, Careers, the old blog and the 2023 sale.",
  number: 11,
  mateName: "Lark",
  files: reviewFiles(FOOTER_DIFF, [
    ["web/src/layout/Footer.tsx", 38, 52],
    ["web/src/layout/footer.css", 12, 9],
  ]),
  build: sheetBuild(11, ["web"]),
  openFold: "what-changed",
};

/** The same Draft, done for a task Dana put on the Board: the change names it and its brief. */
export const FOOTER_TASK_WORK: SheetWork = {
  ...FOOTER_WORK,
  openFold: undefined,
  task: {
    id: "task-footer",
    title: FOOTER_WORK.title,
    source: { kind: "board", putBy: "u-dana", title: FOOTER_WORK.title },
    brief:
      "Group the footer's links under **Shop**, **Help** and **About**, and drop the ones that lead nowhere.\n\nKeep the newsletter sign-up where it is.",
  },
};

const WRAP_DIFF = [
  "diff --git a/web/src/cart/GiftWrap.tsx b/web/src/cart/GiftWrap.tsx",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/web/src/cart/GiftWrap.tsx",
  "@@ -0,0 +1,2 @@",
  "+export function GiftWrap({ checked, onChange }: Props) {",
  "+}",
  "diff --git a/web/src/cart/Cart.tsx b/web/src/cart/Cart.tsx",
  "--- a/web/src/cart/Cart.tsx",
  "+++ b/web/src/cart/Cart.tsx",
  "@@ -52,6 +52,10 @@ export function CartTotals({ order }: Props) {",
  '     <Row label="Items" amount={itemsTotal(order)} />',
  '     <Row label="Delivery" amount={order.delivery} />',
  "+    {order.lines.some((line) => line.giftWrap) ? (",
  '+      <Row label="Gift wrapping" amount={GIFT_WRAP_FEE} />',
  "+    ) : null}",
  '-    <Row label="Total" amount={add(itemsTotal(order), order.delivery)} strong />',
  '+    <Row label="Total" amount={orderTotal(order)} strong />',
  "diff --git a/api/src/orders/total.ts b/api/src/orders/total.ts",
  "--- a/api/src/orders/total.ts",
  "+++ b/api/src/orders/total.ts",
  "@@ -18,7 +18,17 @@ export function orderTotal(order: Order): Money {",
  "   const items = sum(order.lines.map(lineTotal));",
  "-  return add(items, order.delivery);",
  "+  const wrap = giftWrapFee(order);",
  "+  return add(items, order.delivery, wrap);",
  " }",
  " ",
  "+/** Gift wrapping is one flat fee per order, however many plants are wrapped. */",
  '+export const GIFT_WRAP_FEE = money(4, "USD");',
  "+",
  "+function giftWrapFee(order: Order): Money {",
  "+  const wrapped = order.lines.some((line) => line.giftWrap);",
  "+  return wrapped ? GIFT_WRAP_FEE : ZERO;",
  "+}",
  " ",
  " export function lineTotal(line: OrderLine): Money {",
].join("\n");

/** Feature crew's Draft #12, its six files (P56, P57). */
export const WRAP_WORK: SheetWork = {
  title: "Offer gift wrapping at checkout",
  body: "Checkout offers gift wrapping for $4 an order.",
  number: 12,
  mateName: "Lark",
  files: reviewFiles(WRAP_DIFF, [
    ["web/src/cart/GiftWrap.tsx", 42, 0],
    ["web/src/cart/Cart.tsx", 4, 1],
    ["api/src/orders/total.ts", 11, 1],
    ["api/src/orders/packingSlip.ts", 6, 0],
    ["api/test/checkout.wrap.test.ts", 58, 0],
    ["web/src/cart/cart.css", 14, 0],
  ]),
  build: sheetBuild(12, ["web", "api"]),
  versions: 1,
};

/** How long the Draft's run worked, as the conversation that opens its sheet counts it. */
export const SHEET_BUILT_MS = (6 * 60 + 20) * 1000;
/** How long the crew took over the Draft, from its plan to its last piece (P56, P57). */
export const SHEET_CREW_BUILT_MS = 38 * 60 * 1000;
const kitState = (id: string): ChangeSheetKitState =>
  CHANGE_SHEET_KIT.find((entry) => entry.id === id)!;
export const SHEET_READY = kitState("B-ready");
/** The same Draft where HQ offers the reader no Drop. */
export const SHEET_READY_NO_DROP = {
  ...SHEET_READY,
  answer: { ...SHEET_READY.answer, may: SHEET_READY.answer.may.filter((may) => may !== "drop") },
};
export const SHEET_ON_STAGE = kitState("B-merged-on-stage");
export const SHEET_LIVE = kitState("B-merged-live");
export const SHEET_SOL = { tint: "sky", shape: "squircle", state: "idle" } as const;

const REVIEWS_DIFF = [
  "diff --git a/web/src/plant/Reviews.tsx b/web/src/plant/Reviews.tsx",
  "--- a/web/src/plant/Reviews.tsx",
  "+++ b/web/src/plant/Reviews.tsx",
  "@@ -12,7 +12,7 @@ export function Reviews({ plant }: Props) {",
  "-  const reviews = plant.reviews;",
  "+  const reviews = plant.reviews.toSorted(newestFirst);",
  "   return <ReviewList reviews={reviews} />;",
].join("\n");

/** Sol's change #20: a plant's reviews, newest first. */
export const REVIEWS_WORK: SheetWork = {
  title: SHEET_MERGED.title,
  body: SHEET_MERGED.result,
  number: 20,
  mateName: "Sol",
  files: reviewFiles(REVIEWS_DIFF, [["web/src/plant/Reviews.tsx", 1, 1]]),
  build: sheetBuild(20, ["web"]),
  versions: 1,
};

/** What a host hands a change's sheet: its Mate's face, its crew, the work it draws, its task. */
export type KitSheetHost = Pick<
  ChangeReviewViewProps,
  "queue" | "builtMs" | "frame" | "ahead" | "onLineNote"
> & {
  /** Its Mate's face, and its crew's beside it in the head. */
  readonly face?: ReviewFaceProps | undefined;
  readonly crew?: ProcessCrew | undefined;
  /** The work the sheet's step draws, in place of the kit's colours change. */
  readonly work?: SheetWork | undefined;
  /** Its pull request on GitHub, where GitHub mirrors it. */
  readonly pullRequest?: { readonly number: number; readonly url: string } | undefined;
  /** Its holder's Close (a conversation's side panel, the Board's page); none, nothing closes. */
  readonly onClose?: (() => void) | undefined;
};

/** A change's sheet at `state`, drawing what its host hands it. */
export function kitSheet(state: ChangeSheetKitState, host: KitSheetHost): ReactElement {
  const { work } = host;
  return (
    <KitChangeSheet
      {...changeSheetKit(state, {
        face: host.face,
        crew: host.crew,
        pullRequest: host.pullRequest,
        work: work === undefined ? undefined : { ...work, files: work.files.files },
      })}
      ahead={host.ahead}
      onLineNote={host.onLineNote}
      builtMs={host.builtMs}
      diffs={work?.files.diffs}
      frame={host.frame}
      onClose={host.onClose ?? noop}
      queue={host.queue}
    />
  );
}
