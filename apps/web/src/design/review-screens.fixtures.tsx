/**
 * One page a change touches as its review draws it (`ScreenChange`), over the checkout design's own
 * pages: before the change Home said less. Fixtures only.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import { ScreenChange } from "~/components/zerops/designs/app/ReviewScreens";

import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";

const ignore = () => undefined;
const AFTER = PANEL_DESIGN_FILES[CHECKOUT_PATH]!;
/** The design before the change: Home's headline shorter, its button another word. */
const BEFORE: ReadonlyMap<string, DesignText> = new Map(
  [...AFTER].map(([file, each]) => [
    file,
    file === "home.html"
      ? {
          ...each,
          text: each.text
            .replace("Small lots from farms we visit every harvest.", "Coffee, roasted weekly.")
            .replace("Shop this season", "Shop"),
        }
      : each,
  ]),
);
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();
const side = (files: ReadonlyMap<string, DesignText>, reading = false) => ({
  files,
  assets: NO_ASSETS,
  reading,
});
const NOTHING: ReadonlyMap<string, DesignText> = new Map();

export interface ReviewScreensScene {
  readonly screen: string;
  readonly change: "changed" | "added" | "removed" | "reading";
  readonly width?: number;
}

export function ReviewScreensSceneView(scene: ReviewScreensScene) {
  const reading = scene.change === "reading";
  return (
    <div className="p-6" style={{ width: scene.width ?? 820 }}>
      <ScreenChange
        after={scene.change === "removed" ? null : side(reading ? NOTHING : AFTER, reading)}
        before={scene.change === "added" ? null : side(reading ? NOTHING : BEFORE, reading)}
        // As in a review of the project's own design: the page it leaves opens the design.
        onOpen={ignore}
        screen={scene.screen}
      />
    </div>
  );
}

export const reviewScreensScenes = {
  changed: { screen: "home.html", change: "changed" },
  added: { screen: "cart.html", change: "added" },
  removed: { screen: "cart.html", change: "removed" },
  phone: { screen: "pay-phone.html", change: "changed" },
  reading: { screen: "home.html", change: "reading" },
  narrow: { screen: "home.html", change: "changed", width: 360 },
} as const satisfies Record<string, ReviewScreensScene>;
