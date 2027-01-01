import { expect, it } from "vite-plus/test";

import { restartAskAtHq, restartReadersAtHq, type VaultSaved } from "./vaultRestartsAtHq";
import { readWhetherItStands } from "./vaultRun";

const web = { serviceId: "s1", hostname: "web", name: "Web" };
const shared = { kind: "shared" } as const;

const pressed = () => {
  const kinds: string[] = [];
  const run = async (intent: { readonly kind: string }) => {
    kinds.push(intent.kind);
    return { ok: true } as const;
  };
  return { kinds, run };
};

const restartOperations: Parameters<typeof restartReadersAtHq>[1] = {
  restartsListed: async () => new Set<string>(),
  restartsWatched: () => () => false,
  untilServiceRestarts: async (_org, _project, _id, services) => ({
    restarted: services,
    failed: null,
    running: false,
  }),
};

const panelSave = async (saved: VaultSaved) => {
  const { kinds, run } = pressed();
  const ended = await restartReadersAtHq(
    run,
    restartOperations,
    { orgId: "o", projectId: "p" },
    { restart: [web], notRunning: [], deploying: [] } as never,
    { scope: shared, keys: ["K"] },
    async () => saved,
    () => {},
  );
  return { marks: kinds.slice(1), restarted: ended?.restarted.length ?? null };
};

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | if (saved === "refused") { → if (saved !== "written") {
it("CDS-VAULTLOST: A save whose answer was lost is marked neither written nor unwritten, and its restarts are waited for; breaks: HQ never restarts the readers of a value that stands", async () => {
  expect(await panelSave("written")).toEqual({ marks: ["mark-restarts-written"], restarted: 1 });
  expect(await panelSave("refused")).toEqual({
    marks: ["mark-restarts-unwritten"],
    restarted: null,
  });
  expect(await panelSave("unsure")).toEqual({ marks: [], restarted: 1 });
});

/** A save HQ answers with `answers` in turn, true once they are spent: what was sent, its ids by turn, and its end. */
const answeredSave = async (
  answers: ReadonlyArray<boolean>,
  keys: ReadonlyArray<string>,
  restart: ReadonlyArray<typeof web> = [],
  deploying: ReadonlyArray<typeof web> = [],
) => {
  const sent: unknown[] = [];
  const ids: string[] = [];
  const idOf = (id: string) => {
    if (!ids.includes(id)) ids.push(id);
    return ids.indexOf(id);
  };
  const left = [...answers];
  const ended = await restartReadersAtHq(
    async (intent) => {
      if (intent.kind !== "start-vault-restarts") {
        sent.push([intent.kind, idOf(intent.id)]);
        return { ok: true };
      }
      const { id, serviceIds, keys: named, written, deferred } = intent.start;
      sent.push([
        written === true ? "start-written" : "start",
        idOf(id),
        serviceIds,
        named.length,
        ...(deferred?.length ? [deferred] : []),
      ]);
      return left.shift() === false ? { ok: false, message: "No answer." } : { ok: true };
    },
    {
      restartsListed: async () => new Set<string>(),
      restartsWatched: () => () => false,
      untilServiceRestarts: async (_org, _project, _id, services) => ({
        restarted: services,
        failed: null,
        running: false,
      }),
    },
    { orgId: "o", projectId: "p" },
    { restart, notRunning: [], deploying },
    { scope: { kind: "service", serviceId: "s1" }, keys },
    async () => "written",
    () => {},
  );
  return { sent, ended };
};

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | Math.max(1, immediate.length, deferred.length) → Math.max(immediate.length, deferred.length)
it("CDS-VAULTNOREADER: A save whose value no running service reads is told to HQ too, every key of it; breaks: production goes on missing a key somebody saved", async () => {
  const ended = { restarted: [], failed: null, untold: null };
  expect(await answeredSave([], ["K"])).toEqual({
    sent: [
      ["start", 0, [], 1],
      ["mark-restarts-written", 0],
    ],
    ended,
  });
  const many = Array.from({ length: 150 }, (_, at) => `K${at}`);
  expect(await answeredSave([], many, [web])).toEqual({
    sent: [
      ["start", 0, ["s1"], 100],
      ["start", 1, [], 50],
      ["mark-restarts-written", 0],
      ["mark-restarts-written", 1],
    ],
    ended: { ...ended, restarted: [web] },
  });
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | await startEach(true); → void 0;
it("CDS-VAULTRESEND: A save HQ did not take at its start is sent again under the same id once its values stand, and one HQ takes neither time says why; breaks: a second save beside another one restarts nothing and vanishes, or HQ goes on calling its key missing with no word", async () => {
  const again = await answeredSave([false], ["K"], [web]);
  expect(again).toEqual({
    sent: [
      ["start", 0, ["s1"], 1],
      ["start-written", 0, ["s1"], 1],
      ["mark-restarts-written", 0],
    ],
    ended: { restarted: [web], failed: null, untold: null },
  });
  expect((await answeredSave([false, false], ["K"], [web])).ended).toEqual({
    restarted: [],
    failed: { hostname: "web", reason: "No answer.", left: [web] },
    untold: null,
  });
  expect((await answeredSave([false, false], ["K"])).ended).toEqual({
    restarted: [],
    failed: null,
    untold: "No answer.",
  });
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | await startEach(writeAll === null); → await startEach(false);
it("CDS-VAULTNOWRITE: A save with nothing to write is told to HQ as written with its start, and marked no more; breaks: the tab closes after the press and HQ asks again for a value a person left empty", async () => {
  const sent: unknown[] = [];
  const ended = await restartReadersAtHq(
    async (intent) => {
      sent.push(
        intent.kind === "start-vault-restarts"
          ? [intent.kind, intent.start.written, intent.start.leftEmpty]
          : [intent.kind],
      );
      return { ok: true };
    },
    {
      restartsListed: async () => new Set<string>(),
      restartsWatched: () => () => false,
      untilServiceRestarts: async () => ({ restarted: [], failed: null, running: false }),
    },
    { orgId: "o", projectId: "p" },
    null,
    { scope: shared, keys: ["OPTIONAL_X"], leftEmpty: true },
    null,
    () => {},
  );
  expect(sent).toEqual([["start-vault-restarts", true, true]]);
  expect(ended).toEqual({ restarted: [], failed: null, untold: null });
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | ...(save.leftEmpty === true ? { leftEmpty: true } : {}), →
it("CDS-VAULT-LEFTEMPTY: A value left empty is told to HQ as left so with the start of its write, and a value given is not; breaks: the next release asks for the value again", async () => {
  const startOf = async (leftEmpty: boolean) => {
    const starts: unknown[] = [];
    await restartReadersAtHq(
      async (intent) => {
        if (intent.kind === "start-vault-restarts")
          starts.push([intent.start.keys, intent.start.serviceIds, intent.start.leftEmpty]);
        return { ok: true };
      },
      {
        restartsListed: async () => new Set<string>(),
        restartsWatched: () => () => false,
        untilServiceRestarts: async () => ({ restarted: [], failed: null, running: false }),
      },
      { orgId: "o", projectId: "p" },
      null,
      { scope: shared, keys: ["OPTIONAL_X"], leftEmpty },
      async () => "written",
      () => {},
    );
    return starts;
  };
  expect(await startOf(true)).toEqual([[["OPTIONAL_X"], [], true]]);
  expect(await startOf(false)).toEqual([[["OPTIONAL_X"], [], undefined]]);
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | if (refused === null || refused.unsure) follow(parts.length, behind); →
it("CDS-ASKORDERED: The vault follows a value request's restart until it ends; breaks: the row offers Restart while the service waits its turn", async () => {
  const ask = {
    orgId: "o",
    projectId: "p",
    mateProjectId: "m",
    conversationId: "c",
    requestId: "r",
    key: "K",
    scope: shared,
    restart: [web],
    deploying: [],
  };
  const expected = [{ ordered: true, services: [web], behind: true }];
  for (const [write, result] of [
    [null, expected],
    [async () => null, expected],
    [async () => ({ words: "No answer.", unsure: true }), expected],
    [async () => ({ words: "Refused.", unsure: false }), []],
  ] as const) {
    let ordered: string | undefined;
    const tracked: unknown[] = [];
    await restartAskAtHq(
      async (intent) => {
        if (intent.kind === "start-vault-restarts" && intent.followed) ordered = intent.start.id;
        return { ok: true };
      },
      ask,
      write,
      () => {},
      {
        ...restartOperations,
        restartsWatched: () => () => true,
        untilServiceRestarts: async (_org, _project, id, services, _before, behind) => {
          tracked.push({ ordered: id === ordered, services, behind });
          return { restarted: services, failed: null, running: false };
        },
      },
    );
    expect(tracked).toEqual(result);
  }
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | if (!refused.unsure) → if (true)
it("CDS-VAULTLOSTASK: A Mate's ask whose value got no answer leaves HQ to look for it; breaks: HQ tells the Mate the value was not saved while it stands", async () => {
  const askSave = async (unsure: boolean) => {
    const { kinds, run } = pressed();
    const said = await restartAskAtHq(
      run,
      {
        orgId: "o",
        projectId: "p",
        mateProjectId: "m",
        conversationId: "c",
        requestId: "r",
        key: "K",
        scope: shared,
        restart: [web],
        deploying: [],
      },
      async () => ({ words: "No answer.", unsure }),
      () => {},
      restartOperations,
    );
    return [said, ...kinds.slice(1)];
  };
  expect(await askSave(true)).toEqual(["No answer."]);
  expect(await askSave(false)).toEqual(["No answer.", "mark-restarts-unwritten"]);
});

// witness: apps/web/src/zerops/vaultRun.ts | await lookAgain(); → void lookAgain();
it("CDS-VAULTSTANDS: A lost answer is read back from the vault, each read awaited, until one shows the value or six did not; breaks: the page says not saved over a value that stands", async () => {
  const lost = { ok: false, code: null, message: "No answer.", unsure: true } as const;
  const looked = async (standsAt: number) => {
    let reads = 0;
    let shown = 0;
    let asks = 0;
    const outcome = await readWhetherItStands(
      {
        askAgain: async () => {
          asks++;
          shown = reads;
        },
        readProgress: () =>
          (shown >= standsAt
            ? { stage: "done", outcome: "succeeded" }
            : { stage: "uncertain", next: "ask-owner-again" }) as never,
      },
      "r",
      lost,
      async () => {
        await Promise.resolve();
        reads++;
      },
      async () => {},
    );
    return [outcome.ok, asks];
  };
  expect(await looked(2)).toEqual([true, 2]);
  expect(await looked(99)).toEqual([false, 6]);
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | if (failure === undefined) return null; → return null;
it("CDS-ASKUNSEEN: A Mate's ask whose value HQ saw too late says its services did not restart; breaks: the card waits forever for restarts HQ has ended", async () => {
  const saved = async (failure?: object, deploys = false) => {
    let written = 0;
    const said = await restartAskAtHq(
      async (intent) =>
        intent.kind === "mark-restarts-written"
          ? ({ ok: true, operation: { failure } } as never)
          : { ok: true },
      {
        orgId: "o",
        projectId: "p",
        mateProjectId: "m",
        conversationId: "c",
        requestId: "r",
        key: "K",
        scope: shared,
        restart: deploys ? [] : [web],
        deploying: deploys ? [web] : [],
      },
      async () => null,
      () => written++,
      restartOperations,
    );
    return [said, written];
  };
  const at = "2026-12-29T23:00:00Z";
  expect(await saved({ step: "written", code: "not_written", at, origin: "hq" })).toEqual([
    { hostname: "web", reason: "Mate didn't see the value in time" },
    1,
  ]);
  expect(await saved({ step: "token", code: "token_expired", at, origin: "hq" })).toEqual([
    { hostname: "web", reason: "Your Zerops sign-in ran out before it finished" },
    1,
  ]);
  expect(await saved()).toEqual([null, 1]);
  expect(await saved({ step: "written", code: "not_written", at, origin: "hq" }, true)).toEqual([
    "It's saved. Mate didn't see the value in time.",
    1,
  ]);
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | behind, → false,
it("CDS-VAULTBEHIND: A save pressed while another save's restarts run waits as one behind them, though they are over once its values are written; breaks: its row says restarted while its service is about to restart with its value", async () => {
  let another = false;
  const told: boolean[] = [];
  await restartReadersAtHq(
    async () => ({ ok: true }),
    {
      restartsListed: async () => new Set<string>(),
      restartsWatched: () => () => another,
      untilServiceRestarts: async (_org, _project, _id, services, _before, behind) => {
        told.push(behind);
        return { restarted: services, failed: null, running: false };
      },
    },
    { orgId: "o", projectId: "p" },
    { restart: [web], notRunning: [], deploying: [] },
    { scope: shared, keys: ["K"] },
    async () => {
      another = true;
      return "written";
    },
    () => {},
  );
  expect(told).toEqual([true]);
});

const deploying = Array.from({ length: 21 }, (_, i) => ({
  serviceId: `d${i}`,
  hostname: `worker${i}`,
  name: `Worker ${i}`,
}));
const firstTwenty = deploying.slice(0, 20).map((service) => service.serviceId);

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | plan?.deploying ?? [] → []
it("CDS-SAVEDEFERRED: A save sends deploying readers once in parts", async () => {
  const keys = Array.from({ length: 101 }, (_, i) => `K${i}`);
  expect(await answeredSave([], keys, [web], deploying)).toEqual({
    sent: [
      ["start", 0, ["s1"], 100, firstTwenty],
      ["start", 1, [], 100, ["d20"]],
      ["start", 2, [], 1],
      ["mark-restarts-written", 0],
      ["mark-restarts-written", 1],
      ["mark-restarts-written", 2],
    ],
    ended: { restarted: [web], failed: null, untold: null },
  });
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | ask.deploying → []
it("CDS-ASKDEFERRED: An ask tells its Mate once with deploying readers", async () => {
  const starts: unknown[] = [];
  const ids: string[] = [];
  const marks: string[] = [];
  let writes = 0;
  const said = await restartAskAtHq(
    async (intent) => {
      if (intent.kind === "start-vault-restarts") {
        const { id, serviceIds, deferred, tell } = intent.start;
        ids.push(id);
        starts.push([serviceIds, deferred, tell?.mateProjectId]);
      } else if (intent.kind === "mark-restarts-written") marks.push(intent.id);
      return { ok: true };
    },
    {
      orgId: "o",
      projectId: "p",
      mateProjectId: "m",
      conversationId: "c",
      requestId: "r",
      key: "K",
      scope: shared,
      restart: [web],
      deploying,
    },
    async () => {
      writes++;
      return null;
    },
    () => {},
    restartOperations,
  );
  expect(starts).toEqual([
    [["s1"], firstTwenty, "m"],
    [[], ["d20"], undefined],
  ]);
  expect(new Set(ids).size).toBe(2);
  expect(marks).toEqual(ids);
  expect(writes).toBe(1);
  expect(said).toBeNull();
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | if (write === null) parts.reverse(); → if (write !== null) parts.reverse();
it("CDS-ASKLAST: If HQ refuses an extra part of a saved ask, the Mate gets no answer", async () => {
  const starts: unknown[] = [];
  const said = await restartAskAtHq(
    async (intent) => {
      if (intent.kind !== "start-vault-restarts") throw new Error(intent.kind);
      const { deferred, tell } = intent.start;
      starts.push([deferred, tell]);
      return tell === undefined ? { ok: false, message: "Refused" } : { ok: true };
    },
    {
      orgId: "o",
      projectId: "p",
      mateProjectId: "m",
      conversationId: "c",
      requestId: "r",
      key: "K",
      scope: shared,
      restart: [web],
      deploying,
    },
    null,
    () => {},
    restartOperations,
  );
  expect(said).toBe("Refused");
  expect(starts).toEqual([[["d20"], undefined]]);
});
