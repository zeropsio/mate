// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { Popover, PopoverPopup } from "~/components/ui/popover";
import { PortalMarks } from "~/components/ui/portal-gate";
import { Select, SelectItem, SelectPopup } from "~/components/ui/select";

// witness: apps/web/src/components/ui/portal-gate.tsx | return use(PortalGateContext) ? null : <Portal {...marks} {...props} />; → return use(PortalGateContext) ? null : <Portal {...props} />;
it("INS-PANELMARKS: A popover and a list opened inside a surface's marks carry them where the document puts them, outside the surface; breaks: a colour's picker opened from the design panel is no part of the panel, and the open text she colours a word of closes as she presses into it", async () => {
  const shell = document.createElement("div");
  document.body.append(shell);
  const root = createRoot(shell);
  await act(async () =>
    root.render(
      createElement(PortalMarks, {
        marks: { "data-keeps-field": "" },
        children: [
          createElement(
            Popover,
            { key: "picker", open: true },
            createElement(PopoverPopup, null, "Picker"),
          ),
          createElement(
            Select,
            { key: "weight", open: true, items: [{ value: "700", label: "Bold" }] },
            createElement(SelectPopup, null, createElement(SelectItem, { value: "700" }, "Bold")),
          ),
        ],
      }),
    ),
  );
  const marked = (words: string) =>
    [...document.querySelectorAll("[data-keeps-field]")].some((one) =>
      (one.textContent ?? "").includes(words),
    );
  expect([
    marked("Picker"),
    marked("Bold"),
    shell.contains(document.querySelector("[data-keeps-field]")),
  ]).toEqual([true, true, false]);
  await act(async () => root.unmount());
});
