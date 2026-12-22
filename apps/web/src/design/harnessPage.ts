import { holdAppearance } from "~/hooks/useTheme";
import { flowFramedOf, flowThemeOf } from "~/kit/flowAddress";
import { KIT_FLOWS } from "~/kit/kitFlows";
import { sayBootFailed, staleChunkRecovery } from "~/lib/staleChunk";

import type { DesignFlow } from "./mount";

/**
 * The design harness's one page (`design/index.html`, `vite.config.ts`): every `design*.html`
 * address answers with it, and it mounts the named flow or loads the legacy harness. Any other
 * address (`/design/`, the hosted harness's root) is the kit: every component and these flows.
 */
const modules = import.meta.glob("/src/design/*Harness.tsx");
const flows = import.meta.glob<{ default: DesignFlow }>("/src/design/*.flow.tsx");

/**
 * The appearance every harness page draws in, from its query (`flowThemeOf`): held as the page's
 * own (`holdAppearance`), so the root class and every component that asks the app's theme agree,
 * and the person's stored preference stays theirs. A harness that hands the appearance to a
 * component reads it from here.
 */
export const harnessAppearance = flowThemeOf(location.search);

/**
 * The kit frames this page (`flowFramedOf`): a harness that lists its own states leaves the list
 * out, since the kit's picker above the frame stands for it. Opened alone, the page keeps it.
 */
export const harnessFramed = flowFramedOf(location.search);

const here = KIT_FLOWS.find(({ href }) => href === location.pathname);
const load = here === undefined ? undefined : modules[here.module];
const loadFlow = here === undefined ? undefined : flows[here.module];

/**
 * What the page draws comes in modules it asks for once it runs: one that does not arrive reloads
 * the page once, by the app's rule (`lib/staleChunk.ts`), and a second failure says so.
 */
const drawn = (page: Promise<unknown>) =>
  page.catch((error: unknown) => {
    if (staleChunkRecovery.recover(error)) return;
    sayBootFailed([]);
    throw error;
  });

if (here !== undefined && (loadFlow !== undefined || load !== undefined)) {
  document.title = `Mate — ${here.title}`;
  holdAppearance(harnessAppearance);
  if (loadFlow !== undefined) {
    void drawn(
      Promise.all([
        loadFlow(),
        import("./mount"),
        import("react-dom/client"),
        import("../index.css"),
      ]).then(([{ default: flow }, { pageElement }, { createRoot }]) => {
        const host = document.getElementById("design");
        if (host === null) throw new Error("The design page has no mount point");
        const root = createRoot(host);
        // A flow draws each state from its address, so Back and Forward redraw in place. Its rail is
        // its state switch, beside the frame: a floating chip over the frame covered what it shows
        // (the composer's Send).
        const draw = () => {
          const state = new URLSearchParams(location.search).get("state");
          root.render(pageElement(flow, state ?? flow.defaultState));
        };
        window.addEventListener("popstate", draw);
        draw();
      }),
    );
  } else {
    // A legacy harness reads its state from the address once, as it starts: a pick opens it anew.
    void drawn(
      Promise.all([load?.(), import("~/kit/flows/StateSwitch"), import("../index.css")]).then(
        ([, { mountStateSwitch }]) =>
          mountStateSwitch(here, (address) => location.assign(address)).show(location.search),
      ),
    );
  }
} else {
  void drawn(import("./harnessKit").then(({ mountHarnessKit }) => mountHarnessKit()));
}
