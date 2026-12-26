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

const panelSave = async (saved: VaultSaved) => {
  const { kinds, run } = pressed();
  const ended = await restartReadersAtHq(
    run,
    {
      restartsListed: async () => new Set<string>(),
      untilServiceRestarts: async (_org, _project, _id, services) => ({
        restarted: services,
        failed: null,
        running: false,
      }),
    },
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

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | restarts ? [] : [[]] → []
it("CDS-VAULTNOREADER: A save whose value no running service reads is told to HQ too, and stands where HQ refuses the start; breaks: production goes on missing a key somebody saved", async () => {
  const save = async (ok: boolean) => {
    const sent: unknown[] = [];
    const ended = await restartReadersAtHq(
      async (intent) => {
        sent.push(
          intent.kind === "start-vault-restarts"
            ? [intent.kind, intent.start.serviceIds, intent.start.writes, intent.start.keys]
            : intent.kind,
        );
        return { ok };
      },
      {
        restartsListed: () => Promise.reject(new Error("nothing restarts")),
        untilServiceRestarts: () => Promise.reject(new Error("nothing restarts")),
      },
      { orgId: "o", projectId: "p" },
      { restart: [], notRunning: [web], deploying: [] },
      { scope: { kind: "service", serviceId: "s1" }, keys: ["K"] },
      async () => "written",
      () => {},
    );
    return { sent, ended };
  };
  const start = ["start-vault-restarts", [], { serviceIds: ["s1"], shared: false }, ["K"]];
  const ended = { restarted: [], failed: null };
  expect(await save(true)).toEqual({ sent: [start, "mark-restarts-written"], ended });
  expect(await save(false)).toEqual({ sent: [start], ended });
});

// witness: apps/web/src/zerops/vaultRestartsAtHq.ts | if (!refused.unsure) void run( → void run(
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
      },
      async () => ({ words: "No answer.", unsure }),
      () => {},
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
