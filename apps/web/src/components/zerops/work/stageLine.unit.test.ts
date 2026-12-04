import {
  EMPTY_APP_WORK,
  changeWorkKey,
  makeAccountStore,
  projectFlow,
  readsOfState,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import { HqOperation, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import { applicationLadder, canonicalGroupStopsOf } from "@t3tools/client-runtime/zerops";
import { flowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import type { HqPushCi } from "@t3tools/shared/hqDeploys";
import type {
  HqGitNavigationEnvironment,
  HqNavigationEnvironment,
  HqPushNavigationJob,
} from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { boardStageEvidence } from "~/design/project-board.fixtures";

import { releaseStepBar } from "./mergedStep.logic";
import { stageLine } from "@t3tools/client-runtime/zerops/work/stageLine";
import { mergedStageStanding, workStageStanding } from "./stageLine.logic";

const [stage, production] = boardStageEvidence.environments;
const [queued, building, live, failed] = boardStageEvidence.changes;
const at = "2026-12-03T09:05:00Z";
const url = "https://git.example.test/checks/842";
const board = { kind: "board", canAdd: true } as const;
const release = { kind: "release", canAdd: true } as const;
const work = { kind: "work" } as const;
const setup = {
  kind: "environment",
  id: "setup-environment",
  phase: "accepted",
  at,
  acceptedAt: at,
} satisfies HqOperation;
const decodeHqOperation = Schema.decodeUnknownSync(HqOperation);
const remote = {
  url: "https://git.example.test/postcards/web.git",
  repositoryId: "7",
  keptAt: at,
  keptBy: "owner",
  expiresAt: null,
  invalidSince: null,
  via: "token" as const,
  githubAppId: null,
};

function setupFlow(operation: unknown) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "org";
  const appId = "postcards";
  seedHqNavigation(store, orgId, {
    structure: {
      apps: [
        { id: appId, name: "Postcards", projects: [], operation: decodeHqOperation(operation) },
      ],
      ungrouped: [],
    },
  });
  const flow = projectFlow.derive(readsOfState(store.state()), {
    orgId,
    appId,
    hqAddress: undefined,
    viewer: undefined,
  });
  registry.dispose();
  return flow;
}

function flow(
  environments: ReadonlyArray<HqNavigationEnvironment | HqGitNavigationEnvironment>,
  commit = live!.mergedSha!,
) {
  const repos = [{ name: live!.repo, mainHead: commit, updatedAt: at, remote }];
  const repositories = new Map([["web", live!.repo]]);
  const { environments: environmentInputs } = canonicalGroupStopsOf({
    environments,
    projects: [],
    versions: new Map(),
    recipe: {
      tiers: ["stage", "production"],
      repositories,
      productionRepositories: repositories,
      declared: new Map([
        ["stage", ["web"]],
        ["production", ["web"]],
      ]),
    },
    git: { repos },
  });
  return {
    ladder: applicationLadder({ environments: environmentInputs, repos }),
    environmentInputs,
    stageEnvironments: environments.filter(({ tier }) => tier === "stage"),
    merged: boardStageEvidence.changes.map((change) =>
      flowChange(change, "https://hq.example.test"),
    ),
    repos,
    release: { entries: [{ service: "web", commit }], git: undefined, repositories },
  } satisfies NonNullable<Parameters<typeof mergedStageStanding>[0]>;
}

function zeropsStage(sha: string): HqNavigationEnvironment {
  return { ...stage!, jobs: stage!.jobs.filter((job) => job.sha === sha) };
}

function carried(...changes: typeof boardStageEvidence.changes) {
  const rows = new Map<string, AppWorkRow>(
    changes.map((change) => {
      const key = changeWorkKey(change.repo, change.number);
      const didFail = change.number === failed!.number;
      return [
        key,
        {
          key,
          task: null,
          change: { repo: change.repo, number: change.number },
          title: change.title,
          state: "merged",
          ask: didFail ? { kind: "fix", since: at } : null,
          mine: true,
          holder: null,
          mate: change.mateProjectId,
          busy: change.number === building!.number ? ["stage"] : [],
          failed: didFail ? ["stage"] : [],
          stands: {
            stage: change.number === live!.number,
            reason: null,
            release: "pending",
            liveIn: null,
          },
        },
      ];
    }),
  );
  const keys = [...rows.keys()];
  return {
    ...EMPTY_APP_WORK,
    rows,
    answer: {
      notStarted: [],
      phases: { making: [], checked: [], merged: keys, live: [] },
      live: { tag: "v1.2.0", at },
      release: {
        candidate: "release-candidate",
        carries: keys,
        gate: "open" as const,
        reason: null,
        tag: "v1.2.1",
        inFlight: null,
        outside: 0,
      },
    },
  };
}

function gitStage(
  ci: Partial<HqPushCi> | "refused",
  sha = live!.mergedSha!,
): HqGitNavigationEnvironment {
  const branch = "staging";
  const push = {
    id: "stage-push",
    kind: "push",
    service: live!.repo,
    sha,
    state: "pushed",
    cause: "merge",
    ref: branch,
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at,
    endedAt: at,
    supersededBy: null,
    evidence: {
      nextActor: "none",
      nextAction: "Nothing to do",
      confirmed: { ref: "refs/heads/staging", remote, before: null, after: sha, at, via: "answer" },
      ci: {
        sha,
        verdict: "passed",
        watch: "finished",
        failed: [],
        required: null,
        done: 7,
        total: 7,
        reason: null,
        readAt: at,
        until: at,
        ...(ci === "refused" ? {} : ci),
      },
    },
  } satisfies HqPushNavigationJob;
  return {
    ...stage!,
    target: { kind: "git", branch, delivery: "direct" },
    jobs:
      ci === "refused"
        ? [
            {
              ...push,
              state: "refused",
              reason: "Branch rules refused the update",
              evidence: { nextActor: "person", nextAction: "Run again" },
            },
          ]
        : [push],
  };
}

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | if (work || (board && !reader.canAdd)) return undefined; → if (work) return undefined;
it("WK96: An application without Stage offers Add Stage only to an allowed reader", () => {
  const none = mergedStageStanding(flow([production!]), carried(live!));
  expect(stageLine(none, board)?.link).toBe("add");
  expect(stageLine(none, release)?.link).toBe("add");
  expect(stageLine(none, { ...board, canAdd: false })).toBeUndefined();
  expect(stageLine(none, { ...release, canAdd: false })?.link).toBeUndefined();
  expect(stageLine(mergedStageStanding(undefined, undefined), board)).toBeUndefined();
  for (const operation of [setup, { ...setup, tier: "production" }]) {
    expect(stageLine(mergedStageStanding(setupFlow(operation), undefined), board)?.link).toBe(
      "add",
    );
  }
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | if (setup.kind === "going") return { kind: "setup" }; → if (setup.kind === "needs") return { kind: "setup" };
it("WK97: While Stage is being set up the Board and release wait without offering another start", () => {
  const waiting = mergedStageStanding(setupFlow({ ...setup, tier: "stage" }), carried(live!));
  for (const reader of [board, release]) {
    expect(stageLine(waiting, reader)?.tone).toBe("busy");
    expect(stageLine(waiting, reader)?.link).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | ...(board ? { link: "details" } : {}), → ...(board ? { link: "add" } : {}),
it("WK98: Setup failure directs the Board to its details and the release stops offering Add Stage", () => {
  const operation = {
    ...setup,
    tier: "stage",
    failure: { step: "import", origin: "hq", at, code: "recipe_tier_absent" },
  } satisfies HqOperation;
  const stopped = mergedStageStanding(setupFlow(operation), carried(live!));
  expect(stageLine(stopped, board)).toMatchObject({ tone: "failed", link: "details" });
  expect(stageLine(stopped, release)?.link).toBeUndefined();
  expect(stageLine(stopped, work)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | if (row?.busy.includes("stage")) return { kind: "building", place: stage.id }; → if (false) return { kind: "building", place: stage.id };
it("WK99: The Board and release show Stage building main and the card follows its own deploy", () => {
  const app = flow([zeropsStage(building!.mergedSha!), production!]);
  const selection = carried(building!, queued!);
  const current = mergedStageStanding(app, selection);
  expect(stageLine(current, board)?.text).toContain(building!.title);
  expect(stageLine(current, release)?.tone).toBe("busy");
  const onCard = workStageStanding(
    app,
    building!,
    selection.rows.get(changeWorkKey(building!.repo, building!.number)),
    selection.answer,
  );
  expect(stageLine(onCard, work)?.tone).toBe("busy");
  expect(
    workStageStanding(
      app,
      queued!,
      selection.rows.get(changeWorkKey(queued!.repo, queued!.number)),
      selection.answer,
    ),
  ).not.toMatchObject({ kind: "building" });
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | const count = carried?.length; → const count = work?.rows.size;
it("WK100: Running Stage links to the deployment and counts the release carries independently of other Work", () => {
  const app = flow([zeropsStage(live!.mergedSha!), production!]);
  const { answer, ...selection } = carried(live!, queued!);
  const selected = {
    ...selection,
    answer: {
      ...answer,
      release: { ...answer.release, carries: [changeWorkKey(live!.repo, live!.number)] },
    },
  };
  const current = mergedStageStanding(app, selected);
  for (const reader of [board, release]) {
    expect(stageLine(current, reader)).toMatchObject({ place: stage!.id, link: "open" });
    expect(stageLine(current, reader)?.text).toContain("1");
  }
  expect(
    workStageStanding(
      app,
      queued!,
      selection.rows.get(changeWorkKey(queued!.repo, queued!.number)),
      selected.answer,
    ),
  ).toBeUndefined();
  const row = selection.rows.get(changeWorkKey(live!.repo, live!.number));
  const onCard = workStageStanding(app, live!, row, selected.answer);
  expect(stageLine(onCard, work)).toMatchObject({ link: "open", place: stage!.id });
  expect(stageLine(onCard, work)?.text).toBe("On Stage.");
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | if (runsMain && liveTag !== undefined && work?.answer?.release.reason === "nothing-new") → if (runsMain && liveTag !== undefined && work?.answer?.release.reason !== "nothing-new")
it("WK101: Stage at Production's version supplies a Board address and no release line", () => {
  const app = flow([zeropsStage(live!.mergedSha!), production!]);
  const { answer, ...selection } = carried();
  const current = mergedStageStanding(app, {
    ...selection,
    answer: { ...answer, release: { ...answer.release, reason: "nothing-new" } },
  });
  expect(stageLine(current, board)?.text).toContain(answer.live.tag);
  expect(stageLine(current, board)?.link).toBe("open");
  expect(stageLine(current, release)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | if (stands?.stage !== true) return undefined; → if (stands?.stage !== true || flow.ladder.production === "none") return undefined;
it("WK102: Work on Stage can be tried before the application has a first Production release", () => {
  const first = flow([zeropsStage(live!.mergedSha!)]);
  const withProduction = flow([zeropsStage(live!.mergedSha!), production!]);
  const { answer, ...selection } = carried(live!);
  const noRelease = {
    ...answer,
    live: null,
    release: { ...answer.release, carries: null, tag: null },
  };
  const saved = { ...selection, answer: noRelease };
  const current = mergedStageStanding(first, saved);
  expect(stageLine(current, board)?.link).toBe("open");
  expect(stageLine(current, release)?.link).toBe("open");
  const row = selection.rows.get(changeWorkKey(live!.repo, live!.number));
  expect(stageLine(workStageStanding(first, live!, row, noRelease), work)?.link).toBe("open");
  expect(stageLine(workStageStanding(withProduction, live!, row, noRelease), work)?.link).toBe(
    "open",
  );
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | const done = running.reduce((total, record) => total + record.done, 0); → const done = running.reduce((total, record) => total + record.total, 0);
it("WK103: Running Git Stage shows the reported completion counts on the Board and release", () => {
  const app = flow([
    gitStage({ verdict: "running", done: 3, total: 7, watch: "watching" }),
    production!,
  ]);
  const current = mergedStageStanding(app, carried(live!));
  for (const reader of [board, release]) {
    expect(stageLine(current, reader)).toMatchObject({ tone: "busy", branch: "staging" });
    expect(stageLine(current, reader)?.text).toMatch(/\b3\b.*\b7\b/u);
  }
  expect(stageLine(workStageStanding(app, building!, undefined, undefined), work)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | return pushes.some((push) => push.service === repo && sameCommit(push.sha, commit)); → return pushes.some((push) => push.service === repo);
it("WK104: A passed Git Stage check is evidence for a release of the same commits", () => {
  const app = flow([gitStage({}), production!]);
  const different = {
    ...app,
    release: { ...app.release, entries: [{ service: "web", commit: queued!.mergedSha! }] },
  };
  const sameCommit = mergedStageStanding(app, carried(live!));
  const otherCommit = mergedStageStanding(different, carried(live!));
  expect(stageLine(sameCommit, board)).toEqual(stageLine(otherCommit, board));
  expect(stageLine(sameCommit, release)?.text).not.toEqual(stageLine(otherCommit, release)?.text);
  expect(stageLine(sameCommit, release)?.tone).not.toBe("busy");
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | const failure = failed.failed[0]; → const failure = failed.failed.at(1);
it("WK105: A failed Git Stage check supplies its host link to the Board, release and matching card", () => {
  const app = flow([
    gitStage({ verdict: "failed", failed: [{ name: "postcard-build", url }] }),
    production!,
  ]);
  const selection = carried(live!);
  const current = mergedStageStanding(app, selection);
  for (const reader of [board, release]) {
    expect(stageLine(current, reader)).toMatchObject({ tone: "failed", check: { url } });
  }
  const onCard = workStageStanding(
    app,
    live!,
    selection.rows.get(changeWorkKey(live!.repo, live!.number)),
    selection.answer,
  );
  expect(stageLine(onCard, work)?.check?.url).toBe(url);
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | const unreadable = ci.find(({ verdict }) => verdict === "unreadable"); → const unreadable = ci.find(({ verdict }) => verdict === "none");
it("WK106: An unreadable Git Stage check reports the owner's reason without a failed-check link", () => {
  const reason = "Origin rejected access to checks";
  const current = mergedStageStanding(
    flow([gitStage({ verdict: "unreadable", reason, watch: "stopped" }), production!]),
    carried(live!),
  );
  for (const reader of [board, release]) {
    expect(stageLine(current, reader)?.text).toContain(reason);
    expect(stageLine(current, reader)?.check).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | ({ verdict, watch }) => verdict === "none" && watch === "watching", → ({ verdict }) => verdict === "none",
it("WK107: Git Stage without reported checks waits only while HQ is watching", () => {
  const pending = mergedStageStanding(
    flow([gitStage({ verdict: "none", watch: "watching", total: 0, done: 0 })]),
    carried(live!),
  );
  const ended = mergedStageStanding(
    flow([gitStage({ verdict: "none", watch: "finished", total: 0, done: 0 })]),
    carried(live!),
  );
  for (const reader of [board, release]) {
    expect(stageLine(pending, reader)?.tone).toBe("busy");
    expect(stageLine(ended, reader)?.tone).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | ...(reader.kind === "board" ? { retryRepo: refused.service } : {}), → ...(reader.kind !== "work" ? { retryRepo: refused.service } : {}),
it("WK108: A Git Stage push refusal offers Stage's retry on the Board alone", () => {
  const app = flow([gitStage("refused"), production!]);
  const selection = carried(live!);
  const current = mergedStageStanding(app, selection);
  expect(stageLine(current, board)).toMatchObject({ tone: "failed", retryRepo: live!.repo });
  expect(stageLine(current, release)?.retryRepo).toBeUndefined();
  const onCard = workStageStanding(
    app,
    live!,
    selection.rows.get(changeWorkKey(live!.repo, live!.number)),
    selection.answer,
  );
  expect(stageLine(onCard, work)).toMatchObject({ tone: "failed" });
  expect(stageLine(onCard, work)?.retryRepo).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | if (outcome === "offered" && stageFix !== undefined) { → if (outcome === "failed" && stageFix !== undefined) {
it("WK109: An attributed Stage failure gives the release bar recovery first and keeps Release in its menu", () => {
  const app = flow([zeropsStage(failed!.mergedSha!), production!]);
  const failedSelection = carried(failed!);
  const off = mergedStageStanding(app, carried(live!));
  const attributed = mergedStageStanding(app, failedSelection);
  expect(stageLine(attributed, board)).toMatchObject({ tone: "failed", link: "details" });
  expect(stageLine(attributed, work)).toBeUndefined();
  expect(stageLine(attributed, release)?.tone).toBe("failed");
  const candidate = attributed?.kind === "failed" ? attributed.work : undefined;
  expect(candidate?.key).toBe(changeWorkKey(failed!.repo, failed!.number));
  const primary = { label: "Release v1.2.1", enabled: true, safe: false, onPress: () => {} };
  const bar = { outcome: "offered", state: "", primary, ask: undefined } as const;
  const fix = { label: "Ask the Mate to fix it", onPress: () => {} };
  const recommended = releaseStepBar({
    ...bar,
    stageFix: candidate === undefined ? undefined : fix,
  });
  expect(recommended.primary?.intent).toEqual({ kind: "press", action: fix.onPress });
  expect(recommended.menu[0]?.intent).toEqual({ kind: "press", action: primary.onPress });
  expect(off).toMatchObject({ kind: "failed", work: undefined });
  expect(releaseStepBar(bar).primary?.intent).toEqual({ kind: "press", action: primary.onPress });
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | return { kind: "other-source", place: other.id, branches: other.sources }; → return { kind: "other-source", place: other.id, branches: [] };
it("WK110: A held Stage following another branch names its source and offers no new Stage", () => {
  const app = flow([{ ...stage!, sources: ["experiment"] }, production!]);
  const current = mergedStageStanding(app, carried(live!));
  for (const reader of [board, release]) {
    expect(stageLine(current, reader)?.text).toContain("experiment");
    expect(stageLine(current, reader)?.link).toBeUndefined();
  }
});
