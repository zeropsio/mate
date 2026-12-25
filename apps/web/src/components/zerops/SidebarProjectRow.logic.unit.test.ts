import { expect, it } from "vite-plus/test";
import { projectKeyMove, projectRowKind } from "./SidebarProjectRow.logic";
import { waitingNextKey } from "~/zerops/waiting.logic";

const order = ["first", "second", "third"];
const everyDrawn = { drawn: order, order };
const altShift = { altKey: true, shiftKey: true, ctrlKey: false, metaKey: false };

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | before = order[order.indexOf(below) + 1] ?? null; → before = order[order.indexOf(below)] ?? null;
it("MN509: Alt+Shift+Up and Alt+Shift+Down move a focused project by one neighbour into the Custom order, and a move past either end changes nothing; breaks: Alt+Shift+Down leaves the project where it was", () => {
  expect(projectKeyMove({ ...altShift, key: "ArrowUp" }, everyDrawn, "second")).toEqual({
    order: "custom",
    customOrder: ["second", "first", "third"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, everyDrawn, "first")).toEqual({
    order: "custom",
    customOrder: ["second", "first", "third"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, everyDrawn, "second")).toEqual({
    order: "custom",
    customOrder: ["first", "third", "second"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowUp" }, everyDrawn, "first")).toBeUndefined();
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, everyDrawn, "third")).toBeUndefined();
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
  expect(projectKeyMove(altDown, everyDrawn, "first")).toBeUndefined();
  expect(waitingNextKey(altDown)).toBe(true);
  expect(waitingNextKey({ ...altDown, shiftKey: true })).toBe(false);
});

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | customOrder: movedBefore(order, groupId, before) → customOrder: movedBefore(drawn, groupId, before)
it("MN514: Under Mine, Alt+Shift+Up and Alt+Shift+Down move a project past the drawn neighbour and leave every project Mine hides at its place in the Custom order; breaks: a move under Mine writes only the drawn projects and Everyone loses the hidden ones' arrangement", () => {
  const mine = { drawn: ["b", "d"], order: ["a", "b", "c", "d", "e"] };
  expect(projectKeyMove({ ...altShift, key: "ArrowUp" }, mine, "d")).toEqual({
    order: "custom",
    customOrder: ["a", "d", "b", "c", "e"],
  });
  expect(projectKeyMove({ ...altShift, key: "ArrowDown" }, mine, "b")).toEqual({
    order: "custom",
    customOrder: ["a", "c", "d", "b", "e"],
  });
});

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | const mates = input.listed + input.coming; → const mates = input.listed;
it("MN-BORN-ROW: A project's only Mate is one row, Project · Mate, from its birth on, before the listing holds it and after, and a second one being made opens the group; breaks: a new project stands as two rows that jump into one as its Mate is listed", () => {
  const born = projectRowKind({ listed: 0, coming: 1 });
  expect(born).toBe("solo");
  expect(projectRowKind({ listed: 1, coming: 0 })).toBe(born);
  expect(projectRowKind({ listed: 1, coming: 1 })).toBe("group");
  expect(projectRowKind({ listed: 0, coming: 0 })).toBe("bare");
});
