/**
 * A change's pages on the canvas, for `change-canvas.flow.tsx`: the made-up roaster's home page as
 * it stands merged and as change #12 leaves it, both static pages this folder serves.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";

import type { ReviewCanvasProps } from "~/components/zerops/designs/review/ReviewCanvas";
import type { ReviewPage } from "~/components/zerops/designs/review/reviewPages.logic";

const NOW_URL = new URL("./app-page.htm?no-inline", import.meta.url).href;
const CHANGE_URL = new URL("./app-page-changed.htm?no-inline", import.meta.url).href;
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

export const PAGES = [page("app", "app", "/"), page("app:beans", "app · Beans", "/beans")];

/** A state's canvas: its pages, and whether anybody is there to ask (`alone`: nobody). */
export function changeCanvasScene(
  pages: ReadonlyArray<ReviewPage>,
  { alone = false }: { readonly alone?: boolean } = {},
): ReviewCanvasProps {
  return {
    appId: APP,
    number: NUMBER,
    title: "A calmer home page",
    mate: alone ? undefined : "Juno",
    pages,
    onBack: ignore,
    onAsk: ignore,
  };
}
