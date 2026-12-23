import { expect, it } from "vite-plus/test";
import type { ZeropsComputerEvent } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { personComputers } from "../projections/personComputers.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makePersonComputersSink } from "./personComputers.ts";

const frame = (computer: string): ZeropsComputerEvent => ({
  type: "frame",
  computer,
  mimeType: "image/jpeg",
  data: computer,
  width: 460,
  height: 816,
  bounds: { x: 100, y: 50, width: 230, height: 408 },
});
const mac = (extra: object = {}, id = "mac") => ({
  id,
  computer: {
    name: "Studio Mac",
    system: "mac",
    version: "26.5.2",
    confined: true,
    apps: "on",
    missing: [],
  },
  presence: "here",
  app: "com.example.Counter",
  runs: [],
  inUse: false,
  ...extra,
});
const state = (...computers: ReadonlyArray<object>) =>
  ({
    type: "state",
    computers,
    connect: { mac: "m", windows: "w", linux: "l" },
    unreadable: false,
  }) as ZeropsComputerEvent;

function rig() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sink = makePersonComputersSink({ store, environmentId: "mate" });
  sink.session();
  return {
    registry,
    sink,
    view: () => personComputers.derive(readsOfState(store.state()), "mate"),
    /** Each computer and the frame shown under it. */
    shown: () => {
      const view = personComputers.derive(readsOfState(store.state()), "mate");
      return view === undefined || view === "unavailable"
        ? view
        : view.computers.map(({ id, frame: shown }) => [id, shown?.data]);
    },
  };
}

// witness: packages/client-runtime/src/zerops/computers.ts | now.app === before?.app; → before !== undefined;
it("AD41: Another app's window is never shown under a newly opened app, nor another computer's", () => {
  const r = rig();
  r.sink.event(state(mac(), mac({}, "other")));
  r.sink.event(frame("mac"));
  expect(r.shown()).toEqual([
    ["mac", "mac"],
    ["other", undefined],
  ]);
  r.sink.event(state(mac({ app: "com.example.Notes" }), mac({}, "other")));
  expect(r.shown()).toEqual([
    ["mac", undefined],
    ["other", undefined],
  ]);
  r.registry.dispose();
});

// witness: packages/client-runtime/src/zerops/computers.ts | now.app === before?.app; → now.app === before?.app && !now.inUse;
it("AD42: The open app's window stays shown while someone uses the computer, saying so", () => {
  const r = rig();
  r.sink.event(state(mac()));
  r.sink.event(frame("mac"));
  r.sink.event(state(mac({ inUse: true })));
  expect(r.view()).toMatchObject({ computers: [{ inUse: true, frame: frame("mac") }] });
  r.registry.dispose();
});
