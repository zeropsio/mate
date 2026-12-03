import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { createJSONStorage } from "zustand/middleware";

import { createMemoryStorage } from "~/lib/storage";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import { changesLeftByTurnEntries } from "../../chat/conversation.logic";
import { decideReadyWork } from "./useOpenReadyWork";

const thread = { environmentId: EnvironmentId.make("wren"), threadId: ThreadId.make("thread") };
const threadKey = scopedThreadKey(thread);
const groupId = "app";
const work = { repository: "web", number: 42 };
const ready = navigationStandingLiteral(work.number, "Checkout", standingLiterals.ready);
const store = useRightPanelStore;
const { name: storageKey, storage: browserStorage } = store.persist.getOptions();
const panel = () => selectThreadRightPanelState(store.getState().byThreadKey, thread);

let storage = createMemoryStorage();

beforeEach(() => {
  storage = createMemoryStorage();
  store.persist.setOptions({ storage: createJSONStorage(() => storage) });
});

afterEach(() => {
  store.setState(store.getInitialState(), true);
  store.persist.setOptions({ storage: browserStorage });
});

function decide(overrides: Partial<Parameters<typeof decideReadyWork>[0]> = {}) {
  return decideReadyWork({
    threadKey,
    groupId,
    result: { threadKey, changes: [work] },
    standings: [ready],
    opened: store.getState().openedWorkByThreadKey[threadKey] ?? [],
    composing: false,
    ...overrides,
  });
}

// witness: apps/web/src/components/zerops/work/useOpenReadyWork.ts | .findLast((change) => change?.standing?.draft?.kind === "ready" && change.repo !== RECIPE_REPO); → .findLast((change) => change !== undefined && change.repo !== RECIPE_REPO);
it("WK49: A turn that hands over ready work opens it once in the conversation the reader is in", () => {
  const at = "2026-12-03T08:15:00Z";
  const changes = changesLeftByTurnEntries([
    {
      kind: "generic-call",
      id: "describe",
      createdAt: at,
      entry: {
        id: "describe",
        label: "zerops_workflow",
        createdAt: at,
        tone: "tool",
        toolLifecycleStatus: "completed",
        toolInput: { action: "describe-change" },
        detail: JSON.stringify({
          pullRequest: work.number,
          pullRequestUrl: `https://hq.example.invalid/changes/${groupId}/web/${work.number}`,
        }),
      },
    },
  ]);
  const result = { threadKey, changes };
  const working = navigationStandingLiteral(work.number, "Checkout", standingLiterals.working);
  expect(decide({ result, standings: [working] })).toBeNull();
  const target = decide({ result });
  expect(target).toEqual({ groupId, tab: "draft", work });
  if (target === null || target === "typing") throw new Error("Expected a Work target");
  store.getState().openWork(thread, target);
  expect(panel().activeSurfaceId).toBe("work:app");
  expect(decide({ result })).toBeNull();
});

// witness: apps/web/src/rightPanelStore.ts | openedWorkByThreadKey: state.openedWorkByThreadKey, → openedWorkByThreadKey: {},
it("WK50: Closing Work keeps the same ready work closed even after reloading the account", async () => {
  store.getState().openWork(thread, { groupId, tab: "draft", work });
  store.getState().closeSurface(thread, "work:app");
  const saved = await storage.getItem(storageKey!);
  expect(saved).not.toBeNull();
  store.setState(store.getInitialState(), true);
  storage.setItem(storageKey!, saved!);
  await store.persist.rehydrate();

  expect(panel().isOpen).toBe(false);
  expect(decide()).toBeNull();
});

// witness: apps/web/src/components/zerops/work/useOpenReadyWork.ts | if (input.result.threadKey !== input.threadKey) return null; → if (input.result.threadKey === "") return null;
it("WK51: Ready work from another conversation leaves this conversation's sidebar alone", () => {
  const other = { ...thread, environmentId: EnvironmentId.make("another-mate") };
  expect(decide({ result: { threadKey: scopedThreadKey(other), changes: [work] } })).toBeNull();
});

// witness: apps/web/src/components/zerops/work/useOpenReadyWork.ts | if (input.composing) return "typing"; → if (input.composing && work.number === 0) return "typing";
it("WK52: Ready work waits while the reader is typing in that conversation", () => {
  expect(decide({ composing: true })).toBe("typing");
  expect(decide()).toEqual({ groupId, tab: "draft", work });
});

// witness: apps/web/src/components/zerops/work/useOpenReadyWork.ts | if (input.opened.includes(workPageWorkKey(input.groupId, work))) return null; → if (input.opened.length > 0) return null;
it("WK53: A second ready work changes what the existing Work page shows", () => {
  store.getState().openWork(thread, { groupId, tab: "draft", work });
  const second = { ...work, number: 43 };
  const target = decide({
    result: { threadKey, changes: [second] },
    standings: [ready, navigationStandingLiteral(second.number, "Receipt", standingLiterals.ready)],
  });
  expect(target).toEqual({ groupId, tab: "draft", work: second });
  if (target === null || target === "typing") throw new Error("Expected a second Work target");
  store.getState().openWork(thread, target);

  expect(panel().surfaces).toEqual([
    { id: "work:app", kind: "work", groupId, tab: "draft", work: second },
  ]);
  expect(decide()).toBeNull();
});
