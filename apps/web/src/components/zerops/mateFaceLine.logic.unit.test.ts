import { RegistryContext } from "@effect/atom-react";
import { accountReadsAtom, makeAccountStore } from "@t3tools/client-runtime/data";
import { fixtureOrganization, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import { projectMates } from "@t3tools/client-runtime/data/projections/mate";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { useMateConfigurationReading } from "../settingsNext/mates/useMateConfigurationReading";
import { useMateFaceLine } from "./mateFaceLine";
import { cardSecondWords } from "./projects/projectCard.logic.ts";
import { askedMateWord, mateLineOf } from "./mateFaceLine.logic";

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (stopWord !== undefined) return stopWord; → if (false) return stopWord;
it("MN-ASKED-WORD: A Mate whose answer is awaited is said stopped, paused at its limit or idle as its menu row says it; breaks: a Mate that cannot answer reads Idle", () => {
  const idle = { status: null, pausedUntil: undefined };
  const until = (iso: string) => `<${iso}>`;
  expect([
    askedMateWord(idle, undefined, until),
    askedMateWord(idle, "Stopped", until),
    askedMateWord({ ...idle, usageLimited: true, pausedUntil: "T" }, undefined, until),
    askedMateWord({ ...idle, usageLimited: true }, undefined, until),
    askedMateWord(undefined, undefined, until),
  ]).toEqual(["Idle", "Stopped", "Paused until <T>", "Paused", undefined]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | keyWithoutProject: input.keyWithoutProject → keyWithoutProject: undefined
it("MN-KEYLINE: The menu and card keep the missing project ahead of a restart but behind a stop", () => {
  const line = (stop?: "stopped") =>
    mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "age" } },
      askLine: { kind: "ask", text: "Check" },
      outsideHq: false,
      noContainer: false,
      mine: true,
      change: undefined,
      keyRefused: true,
      keyWithoutProject: true,
      away: "restarting",
      stop,
    });
  const second = line();
  expect(second).toEqual({ kind: "zerops-key-refused", keyWithoutProject: true });
  expect(
    cardSecondWords({ second, reply: undefined, askLine: undefined, pausedUntil: (at) => at }).text,
  ).toBe("This Mate's key has no access to its project.");
  expect(line("stopped").kind).toBe("ask");
});

function readRefusal() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  const projectId = "p";
  const candidate = {
    key: projectId,
    project: { id: projectId, name: "p", status: "ACTIVE" },
    service: { id: "s", status: "ACTIVE" },
    group: "ready",
    presence: "known",
  } as const;
  const readings: { line: string | undefined; detail: string | undefined }[] = [];
  function Readings() {
    const members = store.data.project(projectMates, { orgId: ORG, groupId: "app" });
    const member = registry.get(members)![0]!;
    const { chip } = useMateConfigurationReading(
      member,
      projectId,
      candidate,
      undefined,
      undefined,
    );
    const { second } = useMateFaceLine({
      candidate,
      activity: undefined,
      coming: undefined,
      conversationsRead: true,
      owner: undefined,
      reviewWaits: false,
    });
    const line = cardSecondWords({
      second,
      reply: undefined,
      askLine: undefined,
      pausedUntil: (at) => at,
    });
    readings.push({ line: line.text, detail: chip.detail });
    return null;
  }
  try {
    for (const flags of [{ keyRefused: true, keyWithoutProject: true }, {}] as const) {
      const mate = { face: "", madeBy: null, standupRequestedBy: null, ...flags };
      seedHqNavigation(store, ORG, {
        structure: {
          apps: [
            { id: "app", name: "App", projects: [{ projectId, kind: "mate", name: "p", mate }] },
          ],
          ungrouped: [],
        },
        served: { p: { serviceId: "s" } },
      });
      renderToStaticMarkup(
        createElement(RegistryContext, { value: registry }, createElement(Readings)),
      );
    }
    return readings;
  } finally {
    registry.dispose();
  }
}

const reason = "This Mate's key has no access to its project.";

// witness: apps/web/src/components/zerops/mateFaceLine.ts | keyWithoutProject: hqPeople?.keyWithoutProject, → keyWithoutProject: undefined,
it("MN-KEYFACE: The menu and card explain the missing project until navigation clears the refusal", () => {
  const [refused, restored] = readRefusal();
  expect(refused?.line).toBe(reason);
  expect(restored?.line).not.toBe(reason);
});

// witness: apps/web/src/components/settingsNext/mates/useMateConfigurationReading.tsx | keyWithoutProject: personFacts?.keyWithoutProject, → keyWithoutProject: undefined,
it("MN-KEYSETTINGS: Settings explains the missing project until navigation clears the refusal", () => {
  const [refused, restored] = readRefusal();
  expect(refused?.detail).toBe(reason);
  expect(restored?.detail).not.toBe(reason);
});
