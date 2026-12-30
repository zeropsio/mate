import { expect, it } from "@effect/vitest";
import { ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { projectDesignsIn } from "@t3tools/shared/design/format";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import {
  claudeQueryOptionsPatch,
  readClaudeThreadPolicies,
  resolveClaudeThreadSetup,
} from "../../spi/claudeThreadProfile.ts";
import { ThreadToolPolicyRegistry } from "../../spi/threadToolPolicy.ts";
import { crewLane } from "./CrewDefinition.ts";
import { crewUnlistedTools, decideCrewTool, type LiveGateContext } from "./CrewPolicy.ts";
import {
  CrewMateHost,
  CrewThreadDirectory,
  type CrewThreadMember,
  CrewToolHost,
} from "./crewSeams.ts";
import { installCrewThreadPolicy } from "./CrewThreadPolicy.ts";
import { crewThreadTools } from "./CrewTools.ts";

const PERSON_THREAD = ThreadId.make("person-thread");
const CREW_THREAD = ThreadId.make("crew-thread");
const INSTANCE = ProviderInstanceId.make("claudeAgent");

const lane = crewLane(
  { host: "appdev", mountPath: "/var/www/appdev", remotePath: "/var/www" },
  { crew: "main", handle: "backend" },
);

const gate: LiveGateContext = {
  kind: "live",
  member: { crew: "main", handle: "backend", kind: "writer", lane, crewPort: 3001, env: {} },
  foreignMigrations: [],
  codeRoot: "/var/www",
  home: "/home/zerops",
  realpath: (path) => path,
  entriesOf: () => [],
  workspaceRoot: "/var/www",
  turn: "work",
  holdsClaim: false,
  payloadTimeoutSeconds: 600,
};

const backend: CrewThreadMember = {
  crew: "game",
  handle: "backend",
  kind: "writer",
  stint: 2,
  live: true,
  gate,
  prompt: {
    member: {
      handle: "backend",
      kind: "writer",
      lane,
      runsApp: true,
      drawing: projectDesignsIn("/var/www"),
    },
    brief: { title: "Snake", text: "Build a snake game.", doneWhen: [] },
    briefVersion: 3,
    job: "The API.",
    jobVersion: 2,
    memory: false,
  },
  contextWindow: 300_000,
  model: "claude-opus-5-5",
  effort: "high",
  projectRoot: "/var/www",
};

/** The directory the engine would provide, backed by a map the test changes between calls. */
const makeDirectory = (members: Ref.Ref<ReadonlyMap<ThreadId, CrewThreadMember>>) =>
  CrewThreadDirectory.of({
    memberFor: (threadId) =>
      Effect.map(Ref.get(members), (map) => Option.fromUndefinedOr(map.get(threadId))),
    runOf: () => Effect.succeed(undefined),
  });

type HostCall = readonly [method: string, handle: string, input?: unknown];

const makeHost = (calls: Ref.Ref<ReadonlyArray<HostCall>>) => {
  const record = (call: HostCall) => Ref.update(calls, (all) => [...all, call]);
  const answer = (method: string) => (member: CrewThreadMember, input?: unknown) =>
    record([method, member.handle, input]).pipe(
      Effect.as({ text: `${method} done`, isError: false }),
    );
  return CrewToolHost.of({
    report: answer("report"),
    plan: answer("plan"),
    diff: answer("diff"),
    openApp: answer("openApp"),
    showOnDev: answer("showOnDev"),
    takeLanded: answer("takeLanded"),
    propose: answer("propose"),
    withdraw: answer("withdraw"),
    edit: answer("edit"),
    retry: answer("retry"),
    message: answer("message"),
    review: answer("review"),
    finish: answer("finish"),
    memory: answer("memory"),
    sessionStart: (member, source) =>
      record(["sessionStart", member.handle, source]).pipe(Effect.as(`seed for ${member.handle}`)),
    refused: (member, call) => record(["refused", member.handle, call]),
  });
};

/** The Mate's verbs as the engine would take them, recorded with the thread that called each. */
const makeMateHost = (calls: Ref.Ref<ReadonlyArray<HostCall>>) =>
  CrewMateHost.of({
    steer: (threadId, verb) =>
      Ref.update(calls, (all) => [...all, ["steer", threadId, verb] as const]).pipe(
        Effect.as({ text: `${verb.verb} done`, isError: false }),
      ),
  });

/** Runs `body` with the policy installed over the given crew threads. */
const withPolicy = <A>(
  initial: ReadonlyMap<ThreadId, CrewThreadMember>,
  body: (context: {
    readonly members: Ref.Ref<ReadonlyMap<ThreadId, CrewThreadMember>>;
    readonly calls: Ref.Ref<ReadonlyArray<HostCall>>;
  }) => Effect.Effect<A>,
) =>
  Effect.gen(function* () {
    const members = yield* Ref.make(initial);
    const calls = yield* Ref.make<ReadonlyArray<HostCall>>([]);
    return yield* Effect.scoped(
      Effect.gen(function* () {
        yield* installCrewThreadPolicy;
        return yield* body({ members, calls });
      }),
    ).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(CrewThreadDirectory, makeDirectory(members)),
          Layer.succeed(CrewToolHost, makeHost(calls)),
          Layer.succeed(CrewMateHost, makeMateHost(calls)),
        ),
      ),
    );
  }).pipe(Effect.provide(ThreadToolPolicyRegistry.layer));

const setupFor = (threadId: ThreadId) =>
  Effect.flatMap(readClaudeThreadPolicies, (policies) =>
    resolveClaudeThreadSetup(policies, { threadId, instanceId: INSTANCE }),
  );

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | ? undefined → ? ({} as ThreadToolProfile)
it.effect("CM50: A person's thread in a Mate with a crew runs with no crew profile", () =>
  withPolicy(new Map([[CREW_THREAD, backend]]), () =>
    Effect.gen(function* () {
      expect(yield* setupFor(PERSON_THREAD)).toBeUndefined();
    }),
  ),
);

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | : member.value.live → : member.value.stint > 0
it.effect(
  "CM51: A crewmate whose stint is not live runs under the deny-all profile: read-only, no tools, and every call refused, ToolSearch and Read too",
  () =>
    withPolicy(new Map([[CREW_THREAD, { ...backend, live: false }]]), () =>
      Effect.gen(function* () {
        const profile = (yield* setupFor(CREW_THREAD))?.profile;
        expect(profile?.readOnly).toBe(true);
        expect(profile?.tools).toEqual([]);
        for (const toolName of ["Read", "Bash", "ToolSearch", "mcp__crew__crew_report"]) {
          const decision = yield* profile!.decideTool({
            toolName,
            input: { file_path: "/var/www/appdev/.crew/main-backend/a.ts" },
            toolUseId: "t1",
          });
          expect(decision.kind, toolName).toBe("deny");
        }
        for (const toolName of [
          "ToolSearch",
          "Read",
          "mcp__crew__crew_report",
          "mcp__zerops__zerops_logs",
        ]) {
          expect(
            decideCrewTool(
              { kind: "deny-all" },
              { toolName, input: { file_path: "/var/www/appdev/a" } },
            ).kind,
            toolName,
          ).toBe("deny");
        }
      }),
    ),
);

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | readOnly: member.kind !== "writer", → readOnly: member.kind === "reader",
it.effect("CM52: A crewmate is read-only unless it is a writer", () =>
  Effect.gen(function* () {
    for (const [kind, memory, readOnly] of [
      ["writer", false, false],
      ["reader", false, true],
      ["lead", true, true],
    ] as const) {
      const member: CrewThreadMember =
        kind === "writer"
          ? { ...backend, prompt: { ...backend.prompt, memory } }
          : {
              ...backend,
              handle: kind,
              kind,
              gate: { ...gate, member: { crew: "main", handle: kind, kind, env: {} } },
              prompt: { ...backend.prompt, member: { handle: kind, kind }, memory },
            };
      yield* withPolicy(new Map([[CREW_THREAD, member]]), () =>
        Effect.gen(function* () {
          expect((yield* setupFor(CREW_THREAD))?.profile.readOnly, kind).toBe(readOnly);
        }),
      );
    }
  }),
);

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | Option.filter((member) => member.live), → Option.filter((member) => member.stint > 0),
it.effect(
  "CM53: A crewmate's gate, tools and what its session is told judge each call by the crewmate as it is then: a claim taken mid-session lets its verify run, and a stint retired mid-session runs nothing more and is told nothing more",
  () =>
    withPolicy(new Map([[CREW_THREAD, backend]]), ({ members, calls }) =>
      Effect.gen(function* () {
        const { profile } = (yield* setupFor(CREW_THREAD))!;
        const verify = {
          toolName: "mcp__zerops__zerops_verify",
          input: { serviceHostname: "appdev" },
          toolUseId: "t1",
        };
        const report = profile.tools.find((tool) => tool.name === "crew_report")!;
        expect((yield* profile.decideTool(verify)).kind).toBe("deny");

        const claimed = { ...backend, gate: { ...gate, holdsClaim: true } };
        yield* Ref.set(members, new Map([[CREW_THREAD, claimed]]));
        expect(yield* profile.decideTool(verify)).toEqual({ kind: "allow" });
        yield* report.run({ status: "progress", summary: "Menu drawn." });
        expect(yield* profile.onSessionStart!("startup")).toBe("seed for backend");
        const received = [
          ["report", "backend", { status: "progress", summary: "Menu drawn." }],
          ["sessionStart", "backend", "startup"],
        ];
        const heard = Effect.map(Ref.get(calls), (all) =>
          all.filter(([method]) => method !== "refused"),
        );
        expect(yield* heard).toEqual(received);
        yield* Ref.set(members, new Map([[CREW_THREAD, { ...claimed, live: false }]]));
        expect((yield* profile.decideTool(verify)).kind).toBe("deny");
        expect((yield* report.run({ status: "done", summary: "Done." })).isError).toBe(true);
        expect(yield* profile.onSessionStart!("resume")).toBeUndefined();
        expect(yield* heard).toEqual(received);
      }),
    ),
);

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | return decision.kind === "allow" || decision.rewrite === true → return decision.kind === "allow"
it.effect(
  "CM-REFUSEDTOLD: A call the gate refuses a crewmate is told to the crew by its tool and why, never with its input, and one it only asks to write another way is not; breaks: nobody learns what the crew was refused, or a secret in a command reaches the report",
  () =>
    withPolicy(new Map([[CREW_THREAD, backend]]), ({ calls }) =>
      Effect.gen(function* () {
        const { profile } = (yield* setupFor(CREW_THREAD))!;
        yield* profile.decideTool({ toolName: "Read", input: {}, toolUseId: "t1" });
        yield* profile.decideTool({
          toolName: "mcp__zerops__zerops_deploy",
          input: { targetService: "appdev", token: "s3cret" },
          toolUseId: "t2",
        });
        const told = yield* Ref.get(calls);
        expect([told.map(([method, handle]) => [method, handle]), told[0]?.[2]]).toMatchObject([
          [["refused", "backend"]],
          { tool: "zerops_deploy" },
        ]);
        expect(JSON.stringify(told)).not.toContain("s3cret");
      }),
    ),
);

// witness: apps/server/src/zerops/crew/CrewTools.ts | ? [...CREW_TOOLS_BY_KIND[crewmate.kind], "crew_memory"] → ? [...CREW_TOOLS_BY_KIND.lead, "crew_memory"]
it.effect(
  "CM54: A crewmate's tools follow its kind: a writer's Show on dev and taking landed code, a reader's open app and review, the lead's open app, propose, withdraw, edit, message, review and finish, and crew_memory only while the crew keeps memory",
  () =>
    Effect.gen(function* () {
      const host = makeHost(yield* Ref.make<ReadonlyArray<HostCall>>([]));
      for (const [kind, memory, names] of [
        [
          "writer",
          false,
          ["crew_report", "crew_plan", "crew_diff", "crew_show_on_dev", "crew_take_landed"],
        ],
        [
          "reader",
          false,
          ["crew_report", "crew_plan", "crew_diff", "crew_open_app", "crew_review"],
        ],
        [
          "lead",
          false,
          [
            "crew_report",
            "crew_plan",
            "crew_diff",
            "crew_open_app",
            "crew_propose",
            "crew_withdraw",
            "crew_edit",
            "crew_retry",
            "crew_message",
            "crew_review",
            "crew_finish",
          ],
        ],
        [
          "writer",
          true,
          [
            "crew_report",
            "crew_plan",
            "crew_diff",
            "crew_show_on_dev",
            "crew_take_landed",
            "crew_memory",
          ],
        ],
        [
          "reader",
          true,
          ["crew_report", "crew_plan", "crew_diff", "crew_open_app", "crew_review", "crew_memory"],
        ],
      ] as const) {
        const tools = crewThreadTools({ kind, memory }, host, Effect.succeedSome(backend));
        expect(tools.map((tool) => tool.name)).toEqual(names);
      }
    }),
);

// witness: apps/server/src/zerops/crew/CrewTools.ts | inEveryRequest: true, → inEveryRequest: false,
it("CM-TOOLSWHOLE: A crewmate of every kind gets each of its crew tools whole in every request; breaks: on Claude it looks them up by name first, at the start of each piece and again after every compaction", () => {
  const byName = (["writer", "reader", "lead"] as const).flatMap((kind) =>
    crewThreadTools(
      { kind, memory: true },
      makeHost(Ref.makeUnsafe<ReadonlyArray<HostCall>>([])),
      Effect.succeedNone,
    )
      .filter((tool) => tool.inEveryRequest !== true)
      .map((tool) => tool.name),
  );
  expect(byName).toEqual([]);
});

// witness: apps/server/src/zerops/crew/CrewTools.ts | Option.isNone(member) || !member.value.live → Option.isNone(member)
it.effect(
  "CM55: A crew tool called from a thread that is no longer a crewmate's, or from a retired stint, reaches nothing in the crew",
  () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<HostCall>>([]);
      for (const caller of [
        Option.none<CrewThreadMember>(),
        Option.some({ ...backend, live: false }),
      ]) {
        const tools = crewThreadTools(
          { kind: "writer", memory: false },
          makeHost(calls),
          Effect.succeed(caller),
        );
        const report = tools.find((tool) => tool.name === "crew_report")!;
        expect((yield* report.run({ status: "done", summary: "Done." })).isError).toBe(true);
        expect(yield* Ref.get(calls)).toEqual([]);
      }
    }),
);

// witness: apps/server/src/zerops/crew/CrewTools.ts | : host.report(member, report), → : host.report(member, { ...report, status: "progress" }),
it.effect("CM56: crew_report hands the report to the crew as the crewmate that called it", () =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<HostCall>>([]);
    const tools = crewThreadTools(
      { kind: "writer", memory: false },
      makeHost(calls),
      Effect.succeedSome(backend),
    );
    const report = tools.find((tool) => tool.name === "crew_report")!;
    yield* report.run({ status: "done", summary: "The API serves /scores." });
    expect(yield* Ref.get(calls)).toEqual([
      ["report", "backend", { status: "done", summary: "The API serves /scores." }],
    ]);
  }),
);

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | Option.isNone(member) ? crewMateTools(mateHost, thread.threadId) : [], → Option.isSome(member) ? crewMateTools(mateHost, thread.threadId) : [],
it.effect(
  "CM67: A person's thread in a Mate with a crew gets the Mate's verbs on its crew (tell the lead, stop the run, finish it, read its plan, answer a crewmate that asked it, send on a start that waited on it) and a crewmate's thread none of them; each verb reaches the crew with the thread that called it and the crew it names",
  () =>
    withPolicy(new Map([[CREW_THREAD, backend]]), ({ calls }) =>
      Effect.gen(function* () {
        const policies = yield* readClaudeThreadPolicies;
        const policy = Option.getOrThrow(yield* Option.getOrThrow(policies).current);
        const personTools = yield* policy.toolsFor({
          threadId: PERSON_THREAD,
          instanceId: INSTANCE,
        });
        expect(personTools.map((tool) => tool.name)).toEqual([
          "crew_tell_lead",
          "crew_stop_run",
          "crew_finish_run",
          "crew_read_plan",
          "crew_answer",
          "crew_start_again",
          "crew_return_copy",
          "crew_change",
          "crew_remove",
        ]);
        expect(yield* policy.toolsFor({ threadId: CREW_THREAD, instanceId: INSTANCE })).toEqual([]);
        const [tell, stop, finish] = personTools;
        const copy = { crew: "build", run: "run-7", handle: "backend", ref: "return-12" };
        const giveBack = personTools.find((tool) => tool.name === "crew_return_copy")!;
        expect((yield* giveBack.run({ ...copy, ref: " " })).isError).toBe(true);
        yield* giveBack.run(copy);
        yield* tell!.run({ words: "Keep going with the original plan." });
        yield* stop!.run({});
        yield* finish!.run({ crew: "Build crew" });
        yield* tell!.run({ words: "The models are in.", own: true });
        expect((yield* tell!.run({ words: "  " })).isError).toBe(true);
        expect(yield* Ref.get(calls)).toEqual([
          ["steer", PERSON_THREAD, { verb: "returnCopy", ...copy }],
          ["steer", PERSON_THREAD, { verb: "tell", words: "Keep going with the original plan." }],
          ["steer", PERSON_THREAD, { verb: "stop" }],
          ["steer", PERSON_THREAD, { verb: "finish", crew: "Build crew" }],
          ["steer", PERSON_THREAD, { verb: "tell", words: "The models are in.", own: true }],
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/crew/CrewTools.ts | export const keepsHandoffs = (kind: CrewMemberKind): boolean => kind !== "lead"; → export const keepsHandoffs = (kind: CrewMemberKind): boolean => kind !== "reader";
it.effect(
  "CM73: The lead's crew_memory offers no handoff, which belongs to a piece and the lead takes none: a handoff from the lead is refused before it reaches the memory, and a builder's is kept; breaks: a lead that keeps its notes as a handoff fails every first memory call",
  () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<HostCall>>([]);
      const host = makeHost(calls);
      const handoff = {
        action: "add",
        kind: "handoff",
        topic: "plan",
        text: "Theo builds the count.",
      };
      const answers = [];
      for (const member of [{ ...backend, handle: "lead", kind: "lead" as const }, backend]) {
        const tools = crewThreadTools(
          { kind: member.kind, memory: true },
          host,
          Effect.succeedSome(member),
        );
        const memory = tools.find((tool) => tool.name === "crew_memory")!;
        answers.push((yield* memory.run(handoff)).isError);
      }
      expect([
        answers,
        (yield* Ref.get(calls)).map(([method, handle]) => `${method}:${handle}`),
      ]).toEqual([[true, false], ["memory:backend"]]);
    }),
);

// witness: apps/server/src/spi/claudeThreadProfile.ts | ...(profile.unlistedTools === undefined ? {} : { disallowedTools: [...profile.unlistedTools] }), → ...(profile.unlistedTools !== undefined ? {} : { disallowedTools: [] }),
it.effect(
  "CM-UNSENT: A live crewmate's Claude session starts with the tools its gate always refuses disallowed, so its model is never sent them",
  () =>
    Effect.gen(function* () {
      const disallowed = withPolicy(new Map([[CREW_THREAD, backend]]), () =>
        Effect.map(
          setupFor(CREW_THREAD),
          (setup) => claudeQueryOptionsPatch(setup!, Effect.runPromise, "startup").disallowedTools,
        ),
      );
      expect(yield* disallowed).toEqual([...crewUnlistedTools("writer")]);
    }),
);

// witness: apps/server/src/zerops/crew/CrewThreadPolicy.ts | unlistedTools: crewUnlistedTools(member.kind), → unlistedTools: crewUnlistedTools("writer"),
it.effect(
  "CM-READERSEARCH: A reader's Claude session starts without Bash, so Claude Code offers it Grep and Glob, and a writer's keeps Bash; breaks: a reviewer has no search at all",
  () =>
    Effect.gen(function* () {
      const withoutBash = (kind: CrewThreadMember["kind"]) =>
        withPolicy(new Map([[CREW_THREAD, { ...backend, kind }]]), () =>
          Effect.map(setupFor(CREW_THREAD), (setup) =>
            claudeQueryOptionsPatch(setup!, Effect.runPromise, "startup").disallowedTools?.includes(
              "Bash",
            ),
          ),
        );
      expect([yield* withoutBash("reader"), yield* withoutBash("writer")]).toEqual([true, false]);
    }),
);
