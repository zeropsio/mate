import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";

import { Switch } from "~/components/ui/switch";
import type { ComputerActed } from "~/components/zerops/computer.logic";
import { AppsRow, ComputerActivity } from "~/components/zerops/ZeropsComputerDetail";
import { macBook, one, renderBox } from "~/design/your-computer.fixtures";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

// witness: apps/web/src/components/zerops/ZeropsComputerDetail.tsx | {refused === undefined ? null : ( → {refused !== undefined ? null : (
it("YC-APPSREFUSED: The apps switch keeps its reported state and shows why a change was refused until the next press", async () => {
  const refused = "This computer is no longer connected.";
  for (const apps of ["off", "on"] as const) {
    let answer: ComputerActed = { took: true, refused };
    let drawn!: ReactTestRenderer;
    act(() => {
      drawn = create(
        <AppsRow onAct={() => Promise.resolve(answer)} one={one("mac", { ...macBook, apps })} />,
      );
    });
    const toggle = () => drawn.root.findByType(Switch);
    const press = () => act(async () => toggle().props.onCheckedChange(apps === "off"));
    await press();
    expect(toggle().props.checked).toBe(apps === "on");
    expect(JSON.stringify(drawn.toJSON())).toContain(refused);
    answer = { took: true };
    await press();
    expect(JSON.stringify(drawn.toJSON())).not.toContain(refused);
  }
});

const run = { id: "r1", label: "Rendering", startedAt: 0 };

// witness: apps/web/src/components/zerops/ZeropsComputerDetail.tsx | if (refused !== undefined) setStops( → if (!acted.took) setStops(
it("YC-STOPAGAIN: A run whose Stop did not reach its computer says so and can be stopped again once that is back; breaks: the run goes on and its Stop turns for good", async () => {
  let answer: ComputerActed = { took: true, refused: "The computer did not answer." };
  const page = (presence: "here" | "away") => (
    <ComputerActivity
      lines={undefined}
      mateName="Juno"
      onAct={() => Promise.resolve(answer)}
      one={one("box", renderBox, { presence, runs: presence === "here" ? [run] : [] })}
      readPicture={() => Promise.resolve({ kind: "failed" })}
    />
  );
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(page("here"));
  });
  const stop = () => drawn.root.findByProps({ "aria-label": "Stop Rendering", type: "button" });
  const press = () => act(async () => stop().props.onClick({}));
  await press();
  expect(JSON.stringify(drawn.toJSON())).toContain("The computer did not answer.");
  act(() => drawn.update(page("away")));
  act(() => drawn.update(page("here")));
  expect(stop().props.disabled).toBe(false);
  answer = { took: true };
  await press();
  expect(stop().props.disabled).toBe(true);
  expect(JSON.stringify(drawn.toJSON())).not.toContain("The computer did not answer.");
});
