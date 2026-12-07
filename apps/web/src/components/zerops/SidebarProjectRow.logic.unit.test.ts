import { expect, it } from "vite-plus/test";
import { projectReorderKey } from "./SidebarProjectRow.logic";
import { movedBefore } from "~/zerops/projectOrderPreference";
import { keyboardTarget } from "./SidebarProjectReorder";

// witness: apps/web/src/components/zerops/SidebarProjectRow.logic.ts | !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey → event.ctrlKey || event.metaKey || event.shiftKey
it("MN+1: Alt+Up and Alt+Down move a focused project by one neighbor while unmodified arrows keep their list navigation; breaks: walking the list changes the project order", () => {
  const keys = { altKey: true, ctrlKey: false, metaKey: false, shiftKey: false };
  const order = ["first", "second", "third"];

  const up = projectReorderKey({ ...keys, key: "ArrowUp" });
  expect(up).toBe("up");
  const beforeUp = keyboardTarget(order, "second", up!);
  expect(beforeUp).toBe("first");
  expect(movedBefore(order, "second", beforeUp!)).toEqual(["second", "first", "third"]);
  expect(keyboardTarget(order, "first", up!)).toBeUndefined();

  const down = projectReorderKey({ ...keys, key: "ArrowDown" });
  expect(down).toBe("down");
  const beforeDown = keyboardTarget(order, "second", down!);
  expect(beforeDown).toBeNull();
  expect(movedBefore(order, "second", beforeDown!)).toEqual(["first", "third", "second"]);
  expect(keyboardTarget(order, "third", down!)).toBeUndefined();

  expect(projectReorderKey({ ...keys, key: "ArrowDown", altKey: false })).toBeUndefined();
});
