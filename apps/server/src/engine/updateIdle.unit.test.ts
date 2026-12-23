import { expect, it } from "vite-plus/test";
import { ConversationId, RunId, SessionId } from "@t3tools/contracts";

import { initialState, type ConversationState } from "./domain/state.ts";
import { forcedUpdateFacts } from "../update/NativeResume.ts";
import { WATCHDOG_SILENCE_MS } from "./domain/decide.runs.ts";
import { engineStateBlockers, leftToRestart, restartClosesSession } from "./updateIdle.ts";
import { fired, note, play, r, running, signal, T, T0 } from "./testing/scene.ts";

const thread = "crew-main-mira-1/s/1";
/** A crewmate conversation of a crew removed long ago, as a Mate's drain found it: archived, on a
 * driver this Mate no longer runs, its last session closed by a restart, no run. */
const archived: ConversationState = {
  ...initialState(ConversationId.make("crew-main-mira-1")),
  archived: true,
  agent: { instanceId: "cursor", driver: "cursor", model: null, profile: { kind: "mate" } },
  lastNativeRef: thread,
  lastRunDriver: "cursor",
};
const open = (nativeRef: string): ConversationState["session"] => ({
  id: SessionId.make("s1"),
  driver: "cursor",
  requestedModel: null,
  instanceId: "cursor",
  model: null,
  options: null,
  runtimeMode: null,
  nativeRef,
  capabilities: { steer: false },
  closeAttempts: 0,
});

// witness: apps/server/src/engine/updateIdle.ts | ): boolean => state.session?.nativeRef === thread || providerHolds; → ): boolean => state.session?.nativeRef === thread || !providerHolds;
it("BOOT-RESUMEHELD: Only a native session open now, the engine's or the provider's, on the thread the next session opens on, is the update's to prove it resumes; a closed one, an archived crewmate's on a driver the Mate no longer runs among them, holds nothing, and its live run still holds; breaks: a Mate's updates wait forever on a conversation nobody can open again", () => {
  expect(engineStateBlockers(archived)).toEqual([]);
  expect(restartClosesSession(archived, thread, false)).toBe(false);
  expect(restartClosesSession({ session: open(thread) }, thread, false)).toBe(true);
  expect(restartClosesSession(archived, thread, true)).toBe(true);
  expect(restartClosesSession({ session: open("crew-main-mira-1/s/0") }, thread, false)).toBe(
    false,
  );
  const running = {
    ...archived,
    activeRunId: RunId.make("r1"),
    runs: {
      r1: {
        end: null,
        state: "running",
        admittedAt: 1,
        startedAt: 2,
        waitingOn: null,
        unresponsiveSince: null,
      },
    },
  } as const;
  expect(engineStateBlockers(running)).toContain("active run");
});

// witness: apps/server/src/engine/updateIdle.ts | blockers.push(isUnresponsive(state) ? UNRESPONSIVE_RUN : "active run"); → blockers.push("active run");
it("BOOT-UNRESPONSIVEHELD: A turn marked unresponsive with no call open passes a forced update and is left to the restart, which continues it, while it still holds one that is not forced; a silent turn with a call open, or one that spoke again, holds both; breaks: a turn that never ends keeps its Mate from a forced update", () => {
  const forced = (state: ConversationState) => {
    const blockers = engineStateBlockers(state);
    return { blockers, passes: forcedUpdateFacts({ idle: false, blockers }).idle };
  };
  const silent = [...running, fired("watchdog", r(1), T0 + WATCHDOG_SILENCE_MS)];
  const opens = (key: string, body: "note" | "call") =>
    signal({
      kind: "item-opened",
      turn: T(1),
      key,
      by: { kind: "mate" },
      body:
        body === "note"
          ? note(key)
          : {
              kind: "call",
              step: "command",
              tool: { name: "Bash" },
              words: null,
              state: "running",
              endedAt: null,
            },
    });
  const dead = play(silent).state;
  expect(forced(dead)).toEqual({ blockers: ["unresponsive run"], passes: true });
  expect(leftToRestart(dead)).toBe(true);
  const calling = play([
    ...running,
    opens("k", "call"),
    fired("watchdog", r(1), T0 + WATCHDOG_SILENCE_MS),
  ]).state;
  expect(calling.runs[r(1)]).toMatchObject({ unresponsiveSince: T0 });
  for (const alive of [calling, play([...silent, opens("k", "note")]).state]) {
    expect(forced(alive)).toEqual({ blockers: ["active run"], passes: false });
    expect(leftToRestart(alive)).toBe(false);
  }
});
