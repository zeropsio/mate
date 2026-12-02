import type { ReactElement } from "react";

import { holdAppearance } from "~/hooks/useTheme";
import { flowFramedOf, flowSrc, flowThemeOf, KIT_FLOWS } from "~/kit/kitFlows";

import type { DesignFlow } from "./mount";

export interface HarnessSelection {
  readonly state: string;
  readonly links: ReadonlyArray<{ readonly id: string; readonly href: string }>;
}

interface HarnessModule {
  readonly renderState?: (selection: HarnessSelection) => ReactElement;
}

/**
 * The design harness's one page (`design/index.html`, `vite.config.ts`): every `design*.html`
 * address answers with it, and it mounts the named flow or harness. Any other
 * address (`/design/`, the hosted harness's root) is the kit: every component and these flows.
 */
const modules = import.meta.glob<HarnessModule>("/src/design/*Harness.tsx");
const flows = import.meta.glob<{ default: DesignFlow }>("/src/design/*.flow.tsx");

async function mount(view: ReactElement | Promise<ReactElement>) {
  const [element, { createRoot }] = await Promise.all([
    view,
    import("react-dom/client"),
    import("../index.css"),
  ]);
  const host = document.getElementById("design");
  if (host === null) throw new Error("The design page has no mount point");
  createRoot(host).render(element);
}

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
const state = new URLSearchParams(location.search).get("state");
const flowModule = here?.states?.find(({ id }) => id === state)?.module ?? here?.module;
const load = here === undefined ? undefined : modules[here.module];
const loadFlow = flowModule === undefined ? undefined : flows[flowModule];

if (here !== undefined && (loadFlow !== undefined || load !== undefined)) {
  document.title = `Mate — ${here.title}`;
  holdAppearance(harnessAppearance);
  if (loadFlow !== undefined) {
    void mount(
      Promise.all([loadFlow(), import("./mount")]).then(([{ default: flow }, { stateElement }]) =>
        stateElement(flow, state ?? flow.defaultState),
      ),
    );
  } else {
    void load?.().then(({ renderState }) => {
      if (renderState === undefined) return;
      const states = here.states ?? [];
      return mount(
        renderState({
          state: state ?? states[0]?.id ?? "",
          links: harnessFramed
            ? []
            : states.map((entry) => ({
                id: entry.id,
                href: flowSrc(here, entry, harnessAppearance),
              })),
        }),
      );
    });
  }
} else {
  void import("./harnessKit").then(({ mountHarnessKit }) => mountHarnessKit());
}
