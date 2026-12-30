// @effect-diagnostics nodeBuiltinImport:off -- the rule it tests is a stylesheet's text.
import * as NodeFS from "node:fs";
import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";
import { Crumbs } from "~/components/zerops/system/Crumbs";
import { FaceCard } from "~/components/zerops/system/FaceCard";

/** What a transition may capture of the page it opens: layers that hold no press. */
const PICTURES = /\[data-(crumb-layer|place-layer|mate-stage-face)\]$/;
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

/** The source the web ships, a file each: no test, and no `design/` page, which can keep a lost name. */
function sources(dir = new URL("../", import.meta.url)): ReadonlyArray<string> {
  return NodeFS.readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$|^design\//.test(path))
    .map((path) => NodeFS.readFileSync(new URL(path, dir), "utf8"));
}

/** Whether a file writes an attribute (a selector's `[…]` does not), or sets it through `dataset`, and holds its value if named. */
function writes(code: string, name: string, value: string | undefined): boolean {
  const key = name
    .replace(/^data-/, "")
    .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
  return (
    new RegExp(`(?<!\\[)${name}"?\\s*[=:,}]|"${name}";|dataset\\.${key} =`).test(code) &&
    (value === undefined || code.includes(`"${value}"`))
  );
}

// witness: apps/web/src/styles/foundation.css | [data-zerops-surface="mate-face-preview"], → .mate-face-preview,
it("PT-NAMED: Every element a transition's rule selects by is one the app draws; breaks: a face renamed in the markup stops going to its Mate's page", () => {
  const css = NodeFS.readFileSync(new URL("./foundation.css", import.meta.url), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const selectors = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, on, body]) => /view-transition/.test(on! + body!))
    .map(([, on]) => on!)
    .join("\n");
  const files = sources();
  const drawn = files
    .flatMap((code) => code.match(/className=(?:"[^"]*"|\{[^}]*\})/g) ?? [])
    .join("\n");
  const classes = [...selectors.matchAll(/(?<![\w*(-])\.([\w-]+)/g)].map(([, name]) => name!);
  const attributes = [...selectors.matchAll(/\[(data-[\w-]+)(?:="([^"]+)")?\]/g)];
  expect(classes).toContain("page-crumbs");
  expect(attributes.length).toBeGreaterThan(10);
  expect([
    ...classes.filter((name) => !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(drawn)),
    ...attributes
      .filter(([, name, value]) => !files.some((code) => writes(code, name!, value)))
      .map(([all]) => all),
  ]).toEqual([]);
});

// witness: apps/web/src/components/zerops/system/FaceCard.tsx | any-hover:has-[>[data-face-card-press]:hover]:bg-foreground/9 → has-[>[data-face-card-press]:hover]:bg-foreground/9
it("PT-HOVER: A face card lights under a hovering pointer but a tap on a touch-only phone leaves no highlight", () => {
  const css = NodeFS.readFileSync(new URL("./foundation.css", import.meta.url), "utf8");
  const guarded = /@custom-variant (\S+)\s*\{\s*@media \(any-hover: hover\)/g;
  const requiresHover = [...css.matchAll(guarded)].map(([, variant]) => `${variant}:`);
  let view: ReactTestRenderer | undefined;
  act(() => {
    view = create(
      createElement(FaceCard, {
        figure: null,
        title: "Member",
        press: createElement("button", { className: "" }),
      }),
    );
  });
  const card = view!.root.findByType("button").parent!;
  const effects = String(card.props.className)
    .split(/\s+/)
    .filter((rule) => rule.includes(":hover]"));
  act(() => view?.unmount());
  for (const [canHover, lights] of [
    [false, false],
    [true, true],
  ] as const) {
    expect(
      effects.some((rule) => canHover || !requiresHover.some((guard) => rule.startsWith(guard))),
    ).toBe(lights);
  }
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
