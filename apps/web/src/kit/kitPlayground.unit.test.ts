import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { Badge } from "~/components/ui/badge";

import { kitSearchQuery, validateKitSearch } from "./kitAppearance.ts";
import { decodeKitArgs, encodeKitArgs, type KitArgs } from "./kitPlayground.ts";
import badge from "./playground/badge.tsx";
import playground from "./playground/switch.tsx";

// witness: apps/web/src/kit/kitPlayground.ts | encodeURIComponent(value).replaceAll("!", "%21") → encodeURIComponent(value)
it("DH-PLAYGROUND: A playground link keeps a switch label of !false or !true as text alongside its boolean settings", () => {
  for (const label of ["!false", "!true"]) {
    const values = { label, checked: false, disabled: true };
    const args = encodeKitArgs(values, playground.initial);
    const query = kitSearchQuery(args === undefined ? {} : { args });
    const search = validateKitSearch(Object.fromEntries(new URLSearchParams(query)));
    expect(decodeKitArgs(search.args)).toEqual(values);
  }
});

function checkBadge(args: KitArgs, props: ComponentProps<typeof Badge>, jsx: string) {
  expect(renderToStaticMarkup(badge.render(args))).toContain(
    renderToStaticMarkup(createElement(Badge, props)),
  );
  expect(badge.jsx(args)).toBe(jsx);
}

// witness: apps/web/src/kit/playground/badge.tsx | count: true, ...ring → count: true
it("DH-BADGE-COUNT: A copied Badge count keeps its hollow setting only when it sits beside a label", () => {
  const args = { form: "count", children: "2", hollow: true };
  const props = { tone: "success", count: true, children: "2" } as const;
  for (const corner of ["in", "out"] as const) {
    checkBadge(
      { ...args, corner },
      { ...props, corner },
      `<Badge tone="success" count corner="${corner}">2</Badge>`,
    );
  }
  checkBadge(
    { ...args, corner: "none" },
    { ...props, hollow: true },
    '<Badge tone="success" count hollow>2</Badge>',
  );
  checkBadge({ ...args, hollow: false }, props, '<Badge tone="success" count>2</Badge>');
});

// witness: apps/web/src/kit/playground/badge.tsx | dot: true, pulse, ...ring → dot: true, ...ring
it("DH-BADGE-DOT: A copied info dot follows the pulse switch even when it is off", () => {
  const args = { form: "dot", tone: "info" };
  const props = { tone: "info", dot: true, children: "Running" } as const;
  for (const [pulse, source] of [
    [true, "pulse"],
    [false, "pulse={false}"],
  ] as const) {
    checkBadge(
      { ...args, pulse },
      { ...props, pulse },
      `<Badge tone="info" dot ${source}>Running</Badge>`,
    );
  }
});

// witness: apps/web/src/kit/kitPlayground.ts | children === "" || / → /
it("DH-BADGE-TEXT: A copied Badge keeps an empty label or JSX as literal text", () => {
  for (const children of ["", "<2", "{count}", "A &amp; B"]) {
    const pill = { tone: "neutral", door: true, children } as const;
    checkBadge(pill, pill, `<Badge door>{"${children}"}</Badge>`);
  }
});
