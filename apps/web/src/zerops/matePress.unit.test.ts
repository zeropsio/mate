import {
  initialContainer,
  initialEnvironment,
  type ContainerMachine,
  type EnvironmentMachine,
} from "@t3tools/client-runtime/zerops/environments";
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { pressUnderWay } from "~/lib/pressWait";

import { MATE_HOLD_WAIT_MS, pressOnMate, whileMateHeld, type PressedMates } from "./matePress";

const ENV = EnvironmentId.make("env-a");
const KEY = "project-1:service-1";

const fresh = initialEnvironment({ record: ENV });
const linked = (phase: "connected" | "connecting"): EnvironmentMachine => ({
  ...fresh,
  credential: { kind: "held", environmentId: ENV } as EnvironmentMachine["credential"],
  link: { ...fresh.link, phase } as EnvironmentMachine["link"],
});

/** The account's Mates as a page has them, each change of them told, and its clock moved by hand. */
const page = (machine: EnvironmentMachine | null, expected = true) => {
  const listeners = new Set<() => void>();
  const timers = new Map<() => void, number>();
  let now = 0;
  const state = { machine, expected, held: 0, containers: new Map<string, ContainerMachine>() };
  const mates: PressedMates = {
    hold: () => {
      state.held += 1;
      return () => {
        state.held -= 1;
      };
    },
    links: () => ({
      machines: new Map(state.machine === null ? [] : [[KEY, state.machine]]),
      containers: state.containers,
    }),
    expected: () => state.expected,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    after: (ms, run) => {
      timers.set(run, now + ms);
      return () => {
        timers.delete(run);
      };
    },
  };
  const change = (next: Partial<typeof state>) => {
    Object.assign(state, next);
    for (const listener of listeners) listener();
  };
  const pass = (ms: number) => {
    now += ms;
    for (const [run, at] of timers) if (at <= now) run();
  };
  return { mates, state, change, pass };
};

/** A command that answers `answer`, and how often it was sent. */
const command = (answer: string) => {
  const sent = { times: 0 };
  return {
    sent,
    send: () => {
      sent.times += 1;
      return Promise.resolve(answer);
    },
  };
};

/** Every step a settled promise still owes has run. */
const settled = async () => {
  for (let step = 0; step < 10; step += 1) await Promise.resolve();
};

// witness: apps/web/src/zerops/matePress.ts | if (wait !== null) await wait; → if (wait !== null) void wait;
it("CDS-PRESS-WAITS-ONCE: A press made before the Mate connects waits for it and goes once, however often it was pressed; breaks: Continue in a page's first seconds answers that the Mate is not connected", async () => {
  // The page's first moment: HQ has not said its Mates, so none stands for the environment yet.
  const { mates, state, change, pass } = page(null);
  const { sent, send } = command("went");
  const first = pressOnMate(mates, ENV, "continue", send);
  const again = pressOnMate(mates, ENV, "continue", send);
  pass(5_000);
  change({ machine: linked("connecting") });
  await settled();
  expect(sent.times).toBe(0);
  expect(state.held).toBe(1);

  change({ machine: linked("connected") });
  expect(await Promise.all([first, again])).toEqual(["went", "went"]);
  expect(sent.times).toBe(1);
  expect(state.held).toBe(0);
  // Once it went, the same press is a new one.
  await pressOnMate(mates, ENV, "continue", send);
  expect(sent.times).toBe(2);
});

// witness: apps/web/src/zerops/matePress.ts | return await work(); → return work();
it("CDS-PRESS-HELD-WHILE: A send that reads its pictures first holds its Mate from the press to its end, a failed one too; breaks: a message with a picture whose person leaves at once stays until they come back", async () => {
  const { mates, state } = page(linked("connected"));
  let read = () => {};
  const went = whileMateHeld(mates, ENV, async () => {
    await new Promise<void>((resolve) => (read = resolve));
    return "went";
  });
  await settled();
  expect(state.held).toBe(1);
  read();
  expect(await went).toBe("went");
  expect(state.held).toBe(0);
  await expect(whileMateHeld(mates, ENV, () => Promise.reject(new Error("no")))).rejects.toThrow();
  expect(state.held).toBe(0);
});

// witness: apps/web/src/zerops/matePress.ts | waitOfPress(answer); → void answer;
it("CDS-PRESS-WAIT-TOLD: A press that waits for its Mate tells its button, the same press again too, and one that goes at once tells nothing; breaks: Continue pressed while the Mate reconnects looks as if it was never pressed", async () => {
  const { mates, change } = page(linked("connecting"));
  const { send } = command("went");
  const told: Promise<unknown>[] = [];
  const press = () =>
    pressUnderWay(
      (answer) => told.push(answer),
      () => pressOnMate(mates, ENV, "continue", send),
    );
  const first = press();
  void press();
  expect(told).toEqual([first, first]);
  change({ machine: linked("connected") });
  await Promise.all(told);
  await press();
  expect(told).toHaveLength(2);
});

// witness: apps/web/src/zerops/matePress.ts | if (last?.press === press) → if (last !== undefined)
it("CDS-PRESS-IN-ORDER: Two different presses that wait both go, in the order they were pressed; breaks: a name put back while the Mate connects stays the one before", async () => {
  const { mates, change } = page(linked("connecting"));
  const sent: string[] = [];
  const press = (name: string) =>
    pressOnMate(mates, ENV, name, () => Promise.resolve(void sent.push(name)));
  const all = [press("Ada"), press("Bea"), press("Ada")];
  change({ machine: linked("connected") });
  await Promise.all(all);
  expect(sent).toEqual(["Ada", "Bea", "Ada"]);
});

// witness: apps/web/src/zerops/matePress.ts | mates.after(MATE_HOLD_WAIT_MS, done) → mates.after(MATE_HOLD_WAIT_MS * 2, done)
it("CDS-PRESS-WAIT-ENDS: A press on a Mate that never connects goes when its wait ends, and at once where no Mate is expected, so its failure says why; breaks: a press on a Mate that sleeps ends in silence", async () => {
  const { mates, change, pass } = page(linked("connecting"));
  const { sent, send } = command("refused");
  const press = pressOnMate(mates, ENV, "accept", send);
  pass(MATE_HOLD_WAIT_MS);
  await settled();
  expect(sent.times).toBe(1);
  expect(await press).toBe("refused");

  change({ machine: null });
  const early = pressOnMate(mates, ENV, "accept", send);
  change({ expected: false });
  expect(await early).toBe("refused");
  expect(sent.times).toBe(2);
});

// witness: apps/web/src/zerops/matePress.ts | indexDescriptors(machines, containers) → indexDescriptors(machines, new Map())
it("CDS-PRESS-REPLACED: A press stops waiting as soon as the Mate reports a replacement environment", async () => {
  const replacement: ContainerMachine = {
    ...initialContainer(),
    reading: {
      sentAt: { wall: 1_000, mono: 1_000 },
      reading: {
        kind: "ready",
        projectId: "project-1",
        initAt: null,
        descriptor: {
          environmentId: EnvironmentId.make("env-b"),
          serverVersion: "0.16.0",
          update: { read: "pending" },
          identity: "ok",
          identityCheckedAt: null,
        },
      },
    },
  };
  const { mates, change } = page({
    ...fresh,
    presence: { kind: "present", origin: "https://mate.example" },
  });
  const { sent, send } = command("refused");
  const early = pressOnMate(mates, ENV, "accept", send);
  expect(sent.times).toBe(0);
  change({ containers: new Map([[KEY, replacement]]) });
  await settled();
  expect(sent.times).toBe(1);
  await early;

  const late = pressOnMate(mates, ENV, "accept", send);
  expect(sent.times).toBe(2);
  await late;
});
