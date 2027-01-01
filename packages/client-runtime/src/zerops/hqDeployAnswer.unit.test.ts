import { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { HqNavigationJob, HqNavigationServiceJobs } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { jobOf } from "./flow/stopDetail.ts";
import { releaseFailedJob } from "./flow/wayOut.ts";
import { deployAnswerFollowing, deployAnswerSaid, deployFollowText } from "./hq/deployAnswer.ts";
import { followHandedOver, keepHandedOver, updateSaid } from "./hq/deployHandover.logic.ts";
import type { HqJob } from "./hq/environments.ts";

const answer: HqDeployAnswer = {
  jobs: [
    {
      environment: "stage",
      kind: "deploy",
      service: "api",
      sha: "a".repeat(40),
      job: "7",
      state: "building",
      processId: "p1",
      behind: null,
      reason: null,
      evidence: null,
      steps: [{ phase: "building" }],
    },
  ],
  note: null,
};

// witness: packages/client-runtime/src/zerops/hq/deployAnswer.ts | ...(job.steps === undefined ? withoutProgress(outcome) : outcome), → ...outcome,
it("ZV-JOB-HISTORY: A followed job HQ now streams as history, without evidence or steps, shows its streamed state and none of the answer's older progress; one streamed with steps shows those; breaks: a deploy that failed and was run again keeps showing the steps it had when it was pressed", () => {
  const ended = deployAnswerFollowing(
    answer,
    new Map([["7", { state: "failed" as const, reason: "Build failed.", processId: "p1" }]]),
  ).jobs[0]!;
  expect(ended.state).toBe("failed");
  expect("steps" in ended || "evidence" in ended).toBe(false);

  const live = deployAnswerFollowing(
    answer,
    new Map([
      [
        "7",
        {
          state: "building" as const,
          reason: null,
          processId: "p1",
          evidence: null,
          steps: [{ phase: "deploying" }],
        },
      ],
    ]),
  ).jobs[0]!;
  expect(live.steps).toEqual([{ phase: "deploying" }]);
});

const RETRIED = "Zerops or Mate's Git is not answering; it is tried again.";

// witness: packages/client-runtime/src/zerops/hq/deployAnswer.ts | if (reason !== undefined) return `${prefix}queued: ${reason}`; → if (reason === "") return `${prefix}queued`;
it("ZV-ANSWERWORDS: A queued deploy says HQ's reason, else the open deploy HQ names ahead of it, else only that it is queued, and a superseded one says by what; breaks: a deploy waiting for Zerops to answer is said to wait behind a build nobody runs", () => {
  const job = answer.jobs[0]!;
  const said = (
    state: (typeof job)["state"],
    behind: string | null,
    reason: string | null,
    ahead: (typeof job)["state"] = "building",
  ) =>
    deployAnswerSaid({
      jobs: [
        { ...job, state, behind, reason },
        { ...job, job: "6", service: "db", state: ahead },
      ],
      note: null,
    }).environments[0]!.jobs[0]!.standing;
  const verified = deployAnswerSaid({
    jobs: [
      { ...job, state: "queued", behind: "6" },
      { ...job, job: "6", state: "unresolved", verifiedVersionId: "v6" },
    ],
    note: null,
  });
  expect(verified.environments[0]?.jobs.map((entry) => entry.standing)).toEqual(["queued", "live"]);
  const table = [
    ["queued, HQ's reason", said("queued", null, RETRIED)],
    ["queued, reason and behind", said("queued", "6", RETRIED)],
    ["queued, behind an open job of the answer", said("queued", "6", null)],
    ["queued, behind a job that ended", said("queued", "6", null, "live")],
    ["queued, behind a job the answer does not carry", said("queued", "5", null)],
    ["queued, nothing ahead", said("queued", null, null)],
    ["superseded, HQ's reason", said("superseded", null, "superseded by bbbbbbb")],
    ["superseded", said("superseded", null, null)],
    ["a state newer than this build", said("unknown", null, null)],
  ];
  expect(table.map((row) => row.join(" | ")).join("\n")).toBe(
    [
      `queued, HQ's reason | queued: ${RETRIED}`,
      `queued, reason and behind | queued: ${RETRIED}`,
      "queued, behind an open job of the answer | queued behind db aaaaaaa",
      "queued, behind a job that ended | queued",
      "queued, behind a job the answer does not carry | queued behind an earlier deploy",
      "queued, nothing ahead | queued",
      "superseded, HQ's reason | superseded by bbbbbbb",
      "superseded | superseded",
      "a state newer than this build | How this deploy stands could not be read by this version of Mate. Reload to update it.",
    ].join("\n"),
  );
});

const HANDED: HqDeployAnswer = { jobs: [], note: null, planned: false, rollout: "9" };
const LEFT_OUT = "production: api is not in the recipe";
const released: HqJob = {
  id: "7",
  kind: "deploy",
  service: "api",
  sha: "a".repeat(40),
  state: "building",
  cause: "release",
  ref: "v1",
  reason: null,
  processId: null,
  appVersionId: null,
  at: "2026-12-29T00:00:00Z",
  endedAt: null,
} as unknown as HqJob;

// witness: packages/client-runtime/src/zerops/hq/deployAnswer.ts | ? listWords(outcome.services ?? []) || "New services" → ? "New services"
it("ZV-ANSWERSUBJECT: A creation is called by the services it adds, as HQ's navigation names them, and a deploy says its source's size only once HQ measured it; breaks: a roll back repeats under every service that a size is not known", () => {
  const deploy = { ...released, state: "queued" } as const;
  const creation = { ...deploy, id: "8", kind: "delta", service: null, sha: null } as const;
  const said = (now: HqDeployAnswer) => {
    const { text, sourceArchive } = deployAnswerSaid(now).environments[0]!.jobs[0]!;
    return `${text} | ${sourceArchive ?? "no size"}`;
  };
  const followed = (job: HqJob) =>
    said(
      followHandedOver(
        HANDED,
        { cause: "release", ref: "v1" },
        [{ name: "xyz-production", jobs: [job] }],
        undefined,
      ),
    );
  const streamed = deployAnswerFollowing(
    { jobs: [{ ...answer.jobs[0]!, kind: "delta", service: null, sha: null }], note: null },
    new Map([["7", { ...creation, services: ["worker"] }]]),
  );
  const table = [
    ["creation, one service", followed({ ...creation, state: "building", services: ["worker"] })],
    ["creation, three", followed({ ...creation, services: ["worker", "db", "cache"] })],
    ["creation, unnamed", followed({ ...creation, state: "building" })],
    ["creation, named by the stream", said(streamed)],
    ["deploy, size never read", followed(deploy)],
    ["deploy, not measured", followed({ ...deploy, sourceArchiveBytes: null })],
    ["deploy, skipped", followed({ ...deploy, state: "skipped", sourceArchiveBytes: null })],
    ["deploy, measured", followed({ ...deploy, sourceArchiveBytes: 2_000_000 })],
  ];
  expect(table.map((row) => row.join(" | ")).join("\n")).toBe(
    [
      "creation, one service | worker being added | no size",
      "creation, three | worker, db and cache queued | no size",
      "creation, unnamed | New services being added | no size",
      "creation, named by the stream | worker queued | no size",
      "deploy, size never read | api aaaaaaa queued | no size",
      "deploy, not measured | api aaaaaaa queued | no size",
      "deploy, skipped | api aaaaaaa skipped | no size",
      "deploy, measured | api aaaaaaa queued | Source archive: 1.91 MiB",
    ].join("\n"),
  );
});

// witness: packages/client-runtime/src/zerops/hq/deployHandover.logic.ts | if (jobs.length > 0) return { jobs, note: listed?.note ?? null }; → if (jobs.length > 0) return { jobs, note: null };
it("ZV-HANDEDOVER: A handed-over answer says its rollout's jobs beside HQ's note of what it left out, and while it waits HQ's reason for the wait; breaks: a release that left a service out says so only until its first deploy shows", () => {
  const said = (jobs: ReadonlyArray<HqJob>, planned?: boolean, note: string | null = null) => {
    const now = followHandedOver(
      HANDED,
      { cause: "release", ref: "v1" },
      [{ name: "production", jobs }],
      planned === undefined ? undefined : [{ id: "9", planned, note }],
    );
    return `${now.jobs.length} jobs, ${now.planned === false ? "waits" : "planned"}, ${now.note ?? "no note"}`;
  };
  const table = [
    ["rollouts unread", said([])],
    ["unplanned", said([], false)],
    ["unplanned, HQ's reason", said([], false, RETRIED)],
    ["planned without jobs, note", said([], true, LEFT_OUT)],
    ["jobs, no note", said([released], true)],
    ["jobs and note", said([released], true, LEFT_OUT)],
    ["jobs, rollouts unread", said([released])],
  ];
  expect(table.map((row) => row.join(" | ")).join("\n")).toBe(
    [
      "rollouts unread | 0 jobs, waits, Waiting for planning.",
      "unplanned | 0 jobs, waits, Waiting for planning.",
      `unplanned, HQ's reason | 0 jobs, waits, ${RETRIED}`,
      `planned without jobs, note | 0 jobs, planned, ${LEFT_OUT}`,
      "jobs, no note | 1 jobs, planned, no note",
      `jobs and note | 1 jobs, planned, ${LEFT_OUT}`,
      "jobs, rollouts unread | 1 jobs, planned, no note",
    ].join("\n"),
  );
});

// witness: packages/client-runtime/src/zerops/hq/deployHandover.logic.ts | ...kept.jobs.map((job) => standing.get(job.job) ?? job), → ...kept.jobs.flatMap((job) => standing.get(job.job) ?? []),
it("ZV-HANDEDKEPT: A followed answer takes HQ's newer note and jobs, and keeps what it last read once they leave HQ's window; breaks: a finished release turns back into a wait, or never says what it left out", () => {
  const listed = (note: string | null) => [{ id: "9", planned: true, note }];
  const read = (jobs: ReadonlyArray<HqJob>, rollouts: ReturnType<typeof listed> | undefined) =>
    followHandedOver(
      HANDED,
      { cause: "release", ref: "v1" },
      [{ name: "production", jobs }],
      rollouts,
    );
  const web = { ...released, id: "8", service: "web" };
  const says = ({ jobs, note, planned }: HqDeployAnswer) =>
    `${jobs.map(({ service, state }) => `${service} ${state}`).join(", ")} | ${planned === false ? "waits, " : ""}${note}`;
  const steps = [
    [[], undefined],
    [[released], undefined],
    [[web, released], listed(null)],
    [[web, { ...released, state: "live" }], listed(LEFT_OUT)],
    [[], listed(LEFT_OUT)],
    [[], []],
  ] as const;
  let kept: HqDeployAnswer | undefined;
  const table = steps.map(([jobs, rollouts]) => {
    kept = keepHandedOver(
      HANDED,
      kept,
      read(jobs, rollouts as ReturnType<typeof listed>),
      rollouts as ReturnType<typeof listed>,
    );
    return says(kept);
  });
  expect(table.join("\n")).toBe(
    [
      " | waits, Waiting for planning.",
      "api building | null",
      "api building, web building | null",
      `api live, web building | ${LEFT_OUT}`,
      `api live, web building | ${LEFT_OUT}`,
      `api live, web building | ${LEFT_OUT}`,
    ].join("\n"),
  );
});

// witness: packages/client-runtime/src/zerops/hq/deployHandover.logic.ts | if (!listed.planned) return listed.note ?? WAITING_FOR_PLANNING; → if (!listed.planned) return undefined;
it("ZV-UPDATESAID: A Stage's Update says it waits, why, and what HQ left out of it until the application's next rollout; breaks: an Update HQ has not planned looks like one that did nothing", () => {
  const said = (planned: boolean, note: string | null, newer = false, others: string[] = []) =>
    updateSaid(
      HANDED,
      [...(newer ? [{ id: "10", planned: true, note: null }] : []), { id: "9", planned, note }],
      others,
    ) ?? "nothing";
  const table = [
    ["answer unread", updateSaid(undefined, []) ?? "nothing"],
    ["rollouts unread", updateSaid(HANDED, undefined) ?? "nothing"],
    ["unlisted", updateSaid(HANDED, []) ?? "nothing"],
    ["unplanned", said(false, null)],
    ["unplanned behind a newer one", said(false, null, true)],
    ["unplanned, HQ's reason", said(false, RETRIED)],
    ["planned", said(true, null)],
    ["planned, left out", said(true, LEFT_OUT)],
    ["planned, left out, a newer one since", said(true, LEFT_OUT, true)],
    ["planned, left out, another Stage's Update since", said(true, LEFT_OUT, true, ["10"])],
  ];
  expect(table.map((row) => row.join(" | ")).join("\n")).toBe(
    [
      "answer unread | nothing",
      "rollouts unread | nothing",
      "unlisted | nothing",
      "unplanned | Waiting for planning.",
      "unplanned behind a newer one | Waiting for planning.",
      `unplanned, HQ's reason | ${RETRIED}`,
      "planned | nothing",
      `planned, left out | ${LEFT_OUT}`,
      "planned, left out, a newer one since | nothing",
      `planned, left out, another Stage's Update since | ${LEFT_OUT}`,
    ].join("\n"),
  );
});

const verdict = {
  says: {
    word: "failed",
    label: "Deploy failed",
    line: "The service did not become ready.",
    tone: "danger",
    moving: false,
    since: null,
    seen: null,
  },
  turn: "author",
  may: [{ act: "ask-to-fix" }, { act: "open-log" }, { act: "run-again" }],
} as const;
const endedJob = {
  ...released,
  requestedBy: null,
  supersededBy: null,
  state: "failed",
  ...verdict,
} as const;

// witness: packages/client-runtime/src/zerops/hq/deployAnswer.ts | outcome.says?.line || undefined → outcome.reason || undefined
it("ZV-ANSWER-SAYS: The answer, service, brief and release step say the same thing about a readiness failure.", () => {
  const immediate = Schema.decodeUnknownSync(HqDeployAnswer)({
    ...answer,
    jobs: [{ ...answer.jobs[0], ...verdict, state: "failed" }],
  });
  const full = Schema.decodeUnknownSync(HqNavigationJob)(endedJob);
  const brief = Schema.decodeUnknownSync(HqNavigationServiceJobs)({
    service: "api",
    latest: endedJob,
    live: null,
  });
  const said = deployAnswerSaid(immediate).environments[0]!.jobs[0]!;
  expect(said.standing).toBe(verdict.says.line);
  expect(said.line).toBe(verdict.says.line);
  expect(said.text).toContain(verdict.says.line);
  for (const job of [full, brief.latest, releaseFailedJob([full])]) {
    expect(job?.id).toBe(said.jobId);
    expect(jobOf(job, () => "")?.line).toBe(said.line);
  }
});

// witness: packages/client-runtime/src/zerops/hq/deployHandover.logic.ts | ...deployVerdictOf(job), → ...{},
it("ZV-FOLLOW-SAYS: After handover the current job replaces the whole verdict even when the next HQ sends none.", () => {
  const handed = followHandedOver(
    HANDED,
    { cause: "release", ref: "v1" },
    [{ name: "production", jobs: [endedJob] }],
    undefined,
  );
  expect(handed.jobs[0]).toMatchObject(verdict);
  const current = {
    ...released,
    says: { ...verdict.says, line: "Checking the build." },
    turn: "hq",
    may: [],
  };
  const followed = deployAnswerFollowing(handed, new Map([["7", current]]));
  expect(followed.jobs[0]).toMatchObject({ says: current.says, turn: "hq", may: [] });
  const older = deployAnswerFollowing(followed, new Map([["7", released]]));
  expect(older.jobs[0]?.may).toBeUndefined();
  expect(deployAnswerSaid(older).environments[0]?.jobs[0]?.standing).toBe("building");
});

// witness: packages/client-runtime/src/zerops/hq/deployEnd.ts | job.turn?.trim() → true
it("ZV-ANSWER-OLDER: Old HQ keeps its fallback, a new word keeps its line and partial verdicts grant nothing.", () => {
  expect(deployAnswerSaid(answer).environments[0]?.jobs[0]?.standing).toBe("building");
  const says = { ...verdict.says, word: "later", line: "Check the service." };
  const read = (fields: object) =>
    Schema.decodeUnknownSync(HqNavigationJob)({
      ...released,
      requestedBy: null,
      supersededBy: null,
      state: "unresolved",
      ...fields,
    });
  expect(deployFollowText(read({ says, turn: "future", may: [{ act: "future" }] }))).toBe(
    says.line,
  );
  for (const fields of [
    { says, turn: "future", may: [{ act: "future" }] },
    { says, may: [{ act: "run-again" }] },
    { turn: "person", may: [{ act: "run-again" }] },
    { says: { word: "later" }, turn: "person", may: [{ act: "run-again" }] },
    { says, turn: "person" },
  ]) {
    expect(jobOf(read(fields), () => "")?.redeploy).toBeUndefined();
  }
});
