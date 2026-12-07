import { expect, it } from "vite-plus/test";
import { projectKeyMove } from "./SidebarProjectRow.logic";
import { waitingNextKey } from "~/zerops/waiting.logic";

const order = ["first", "second", "third"];
const altShift = { altKey: true, shiftKey: true, ctrlKey: false, metaKey: false };

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | before = onScreen[at + 2] ?? null; → before = onScreen[at + 1] ?? null;
it("MN509: Alt+Shift+Up and Alt+Shift+Down move a focused project by one neighbour into the Custom order, and a move past either end changes nothing; breaks: Alt+Shift+Down leaves the project where it was", () => {
  expect(projectKeyMove({ ...altShift, key: "ArrowUp" }, order, "second")).toEqual({
    order: "custom",
    customOrder: ["second", "first", "third"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, order, "first")).toEqual({
    order: "custom",
    customOrder: ["second", "first", "third"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, order, "second")).toEqual({
    order: "custom",
    customOrder: ["first", "third", "second"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowUp" }, order, "first")).toBeUndefined();
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, order, "third")).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return undefined; → if (!event.altKey || event.ctrlKey || event.metaKey) return undefined;
it("MN510: ⌥↓ on a one-Mate project's row still walks to the next Mate that waits and leaves the project order as it was; breaks: ⌥↓ moves the focused project and turns the sort to Custom", () => {
  const altDown = {
    key: "ArrowDown",
    altKey: true,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
  };
  expect(projectKeyMove(altDown, order, "first")).toBeUndefined();
  expect(waitingNextKey(altDown)).toBe(true);
  expect(waitingNextKey({ ...altDown, shiftKey: true })).toBe(false);
});
