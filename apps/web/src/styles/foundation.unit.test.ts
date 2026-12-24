// @effect-diagnostics nodeBuiltinImport:off -- the rule it tests is a stylesheet's text.
import * as NodeFS from "node:fs";
import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";
import { Crumbs } from "~/components/zerops/system/Crumbs";

/** What a transition may capture of the page it opens: layers that hold no press. */
const PICTURES = /(\[data-(crumb-layer|place-layer|mate-stage-face)\]|\.mate-face-preview)$/;
/** A rule that names only the page being left. */
const LEAVING = /:not\(\[data-page-arrived\]\)|="leaving"\]/;

// witness: apps/web/src/styles/foundation.css | html:not([data-page-arrived]):active-view-transition-type(settings-room) [data-settings-pages] { → html:active-view-transition-type(settings-room) [data-settings-pages] {
it("PT-LIVE: A transition captures the page being left, and of the next one only pictures; breaks: a press made while a page changes lands on nothing", () => {
  const css = NodeFS.readFileSync(new URL("./foundation.css", import.meta.url), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const naming = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) =>
    /view-transition-name:(?!\s*none)/.test(body!),
  );
  expect(naming.length).toBeGreaterThan(5);
  const covers = naming
    .flatMap(([, selectors]) => selectors!.split(/,(?![^(]*\))/))
    .map((selector) => selector.trim().replace(/\s+/g, " "))
    .filter((selector) => !LEAVING.test(selector) && !PICTURES.test(selector));
  expect(covers).toEqual([]);
  expect(css).toMatch(/html::view-transition \{\s*pointer-events: none;/);
});

const holdsPress = (node: ReactTestInstance) =>
  node.findAll((one) => one.type === "button" || one.type === "a").length > 0;

// witness: apps/web/src/components/zerops/system/Crumbs.tsx | <InlineButton className="min-w-0" onClick={crumb.onClick} tone="muted"> → <InlineButton className="min-w-0" onClick={crumb.onClick} tone="muted" {...crumbLayer("press")}>
it("PT-LAYER-PRESSLESS: What a page's transition carries of a trail or a switch holds no press; breaks: a trail's step or a place takes no press while its page changes", () => {
  let view: ReactTestRenderer | undefined;
  act(() => {
    view = create(
      createElement(
        "div",
        null,
        createElement(Crumbs, {
          trail: [{ label: "Overview", onClick: () => undefined }, { label: "Production" }],
        }),
        createElement(PlaceSwitch, {
          name: "bar",
          label: "Places",
          children: createElement(
            "button",
            null,
            createElement(PlaceSwitchItem, { place: "mate", raised: true, children: "Quinn" }),
          ),
        }),
      ),
    );
  });
  const layers = view!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      (node.props["data-crumb-layer"] !== undefined ||
        node.props["data-place-layer"] !== undefined),
  );
  expect(layers).toHaveLength(6);
  expect(layers.filter((layer) => holdsPress(layer) || layer.type === "button")).toEqual([]);
  act(() => view?.unmount());
});
