import { holdAppearance } from "~/hooks/useTheme";
import { flowFramedOf, flowThemeOf } from "~/kit/flowAddress";
import { KIT_FLOWS } from "~/kit/kitFlows";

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

if (here !== undefined && (loadFlow !== undefined || load !== undefined)) {
  document.title = `Mate — ${here.title}`;
  holdAppearance(harnessAppearance);
  if (loadFlow !== undefined) {
    void Promise.all([
      loadFlow(),
      import("./mount"),
      import("~/kit/flows/StateSwitch"),
      import("react-dom/client"),
      import("../index.css"),
    ]).then(([{ default: flow }, { pageElement }, { mountStateSwitch }, { createRoot }]) => {
      const host = document.getElementById("design");
      if (host === null) throw new Error("The design page has no mount point");
      const root = createRoot(host);
      // A flow draws each state from its address, so a pick, Back and Forward redraw in place.
      const draw = () => {
        const state = new URLSearchParams(location.search).get("state");
        root.render(pageElement(flow, state ?? flow.defaultState));
        stateSwitch.show(location.search);
      };
      // A pick moves the address as Back does, so the page's rail follows it too.
      const stateSwitch = mountStateSwitch(here, (address) => {
        history.pushState(null, "", address);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      window.addEventListener("popstate", draw);
      draw();
    });
  } else {
    // A legacy harness reads its state from the address once, as it starts: a pick opens it anew.
    void Promise.all([load?.(), import("~/kit/flows/StateSwitch"), import("../index.css")]).then(
      ([, { mountStateSwitch }]) =>
        mountStateSwitch(here, (address) => location.assign(address)).show(location.search),
    );
  }
} else {
  void import("./harnessKit").then(({ mountHarnessKit }) => mountHarnessKit());
}
