import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { MINIMUM_MATE_SERVER_VERSION } from "../serverCompatibility.ts";
import {
  initialEnvironment,
  transitionEnvironment,
  type DescriptorFacts,
  type EnvironmentEffect,
  type EnvironmentEvent,
  type EnvironmentMachine,
} from "./environmentMachine.ts";
import { mateVoice } from "./mateVoice.ts";
import { reachabilityPhrase, selectReachability, type Reachability } from "./reachability.ts";

const ENV_A = EnvironmentId.make("env-a");

// witness: packages/client-runtime/src/zerops/environments/reachability.ts | return phrase(changeOf(container).text); → return phrase(RESTARTING_PHRASE);
it("EN-CHANGEWORDS: The route and link identify an update whether this tab requested it or the Mate announced it.", () => {
  const local = { level: "updating", overdue: false } as const;
  const restart = { level: "restarting", overdue: false } as const;
  const cases: ReadonlyArray<readonly [Reachability, RegExp]> = [
    [{ kind: "ready", notice: local }, /updating/i],
    [{ kind: "container", container: local }, /updating/i],
    [{ kind: "container", container: { ...restart, by: "update" } }, /updating/i],
    [{ kind: "container", container: { ...restart, by: "announced" } }, /restarting/i],
    [{ kind: "container", container: { ...restart, by: "platform" } }, /restarting/i],
    [{ kind: "ready", notice: { ...restart, by: "you" } }, /restarting/i],
  ];
  for (const [reachability, word] of cases) {
    const input = { reachability, nowMs: 0, mateName: "The Mate" };
    expect(reachabilityPhrase(reachability, input).text).toMatch(word);
    expect(mateVoice({ ...input, conversationShown: true, heldMs: 0 })).toMatchObject({
      text: expect.stringMatching(word),
    });
  }
});

interface Step {
  readonly machine: EnvironmentMachine;
  readonly effects: ReadonlyArray<EnvironmentEffect>;
  readonly nowMs: number;
}

/** One event at `nowMs`. */
const at = (step: Step, event: EnvironmentEvent, nowMs: number): Step => {
  const next = transitionEnvironment(step.machine, event, {
    now: { wall: nowMs, mono: nowMs },
    random: () => 0.5,
  });
  return { machine: next.state, effects: next.effects, nowMs };
};

/** A wanted Mate of a ready, listed container, its exchange in flight. */
const exchanging = (): Step => {
  let step: Step = { machine: initialEnvironment({ record: ENV_A }), effects: [], nowMs: 100_000 };
  for (const event of [
    {
      type: "GUARDS",
      guards: {
        want: true,
        routeTarget: true,
        visible: true,
        verified: true,
        zeropsState: "live",
        budget: true,
      },
    },
    { type: "CONTAINER", container: { level: "ready" } },
    {
      type: "PRESENCE",
      presence: { kind: "present", origin: "https://zcp-1-abc.prg1.zerops.app" },
    },
  ] satisfies ReadonlyArray<EnvironmentEvent>) {
    step = at(step, event, step.nowMs + 1_000);
  }
  return step;
};

/** The exchange in flight refused on the server's version, judged on `descriptor`. */
const versionRefused = (step: Step, descriptor: DescriptorFacts | null): Step => {
  const credential = step.machine.credential;
  if (credential.kind !== "exchanging") throw new Error("no exchange in flight");
  return at(
    step,
    {
      type: "EXCHANGE_FAILED",
      attempt: credential.attempt,
      failure: { class: "refusal", reason: { kind: "version" } },
      descriptor,
    },
    step.nowMs + 1_000,
  );
};

/** A server below the floor, with its tooling's answer about the latest Mate it installs. */
const below = (latest: string | null): DescriptorFacts => ({
  environmentId: ENV_A,
  serverVersion: "0.15.2",
  update: {
    read: "answered",
    update:
      latest === null
        ? null
        : { installed: "0.15.2", latest, available: true, checkedAt: "2026-11-20T10:00:00Z" },
  },
  identity: "ok",
  identityCheckedAt: null,
});

const runs = (effects: ReadonlyArray<EnvironmentEffect>) =>
  effects.flatMap((effect) => (effect.kind === "run" ? [effect.op.kind] : []));

// witness: packages/client-runtime/src/zerops/environments/reachability.ts | return machine.descriptor === null → return machine.descriptor !== null
it("EN18: A Mate reads update-required or update-unavailable only from a descriptor it read, and with none behind a version refusal it reads again", () => {
  const upgradable = versionRefused(exchanging(), below(MINIMUM_MATE_SERVER_VERSION));
  expect(selectReachability(upgradable.machine, ENV_A)).toEqual({
    kind: "update-required",
    actual: "0.15.2",
    minimum: MINIMUM_MATE_SERVER_VERSION,
    latest: "supported",
  });
  const stuck = versionRefused(exchanging(), below(null));
  expect(selectReachability(stuck.machine, ENV_A)).toEqual({ kind: "update-unavailable" });

  const unread = versionRefused(exchanging(), null);
  const verdict = selectReachability(unread.machine, ENV_A);
  expect(verdict.kind).not.toBe("update-required");
  expect(verdict.kind).not.toBe("update-unavailable");
  const credential = unread.machine.credential;
  expect(credential.kind).toBe("backoff");
  const retryAtMs = credential.kind === "backoff" ? credential.retryAt.wall : unread.nowMs;
  const again = at(unread, { type: "TICK" }, retryAtMs);
  expect(runs(again.effects)).toEqual(["exchange"]);
});

// witness: packages/client-runtime/src/zerops/environments/reachability.ts | link.unanswered !== undefined → false
it("EN-UNCHECKED: A held Mate whose link fails because Zerops or HQ leaves its access unchecked is said to wait for them, while it waits for the next try and during it; breaks: the page counts down to a reconnect as if the Mate were down", () => {
  const unanswered = { by: "zerops", sinceMs: 1_000 } as const;
  const verdict = (link: EnvironmentMachine["link"]) =>
    selectReachability(
      {
        ...exchanging().machine,
        credential: {
          kind: "held",
          environmentId: ENV_A,
          installed: true,
          staleBlock: false,
          rereading: null,
        },
        link,
      },
      ENV_A,
    );
  for (const link of [
    { phase: "backoff", retryAtMs: 9_000, unanswered },
    { phase: "connecting", unanswered },
  ] as const) {
    expect(verdict(link)).toEqual({ kind: "unanswered", ...unanswered });
  }
  expect(verdict({ phase: "backoff", retryAtMs: 9_000 })).not.toMatchObject({ kind: "unanswered" });
});
