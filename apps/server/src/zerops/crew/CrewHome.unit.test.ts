import { expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../../config.ts";
import { testTempDir } from "../../testing/testTempDir.ts";
import * as CrewHome from "./CrewHome.ts";

const CREW_YAML = [
  "name: Game team",
  "briefTitle: Space shooter",
  "members:",
  "  - handle: backend",
  "    host: appdev",
  "",
].join("\n");
const CREWMATES_YAML = "crewmates:\n  - handle: backend\n    displayName: Backend\n";
const withHome = <A, E>(workspace: string, body: Effect.Effect<A, E, CrewHome.CrewHome>) =>
  body.pipe(
    Effect.provide(
      CrewHome.layer.pipe(
        Layer.provide(
          ServerConfig.layer({ cwd: workspace } as ServerConfig.ServerConfig["Service"]),
        ),
        Layer.provide(NodeServices.layer),
      ),
    ),
  );

// witness: apps/server/src/zerops/crew/CrewHome.ts | ? "handle-taken" → ? "invalid-definition"
it.effect(
  "CM57: A write that would leave the crew home unparsable, such as a crewmate on a taken handle or one with no job, is refused with its reason and writes nothing",
  () =>
    withHome(
      testTempDir("t3-crew-home-"),
      Effect.gen(function* () {
        const home = yield* CrewHome.CrewHome;
        for (const [yaml, reason] of [
          [`${CREW_YAML}  - handle: backend\n    host: appdev\n`, "handle-taken"],
          [CREW_YAML, "invalid-definition"],
        ] as const) {
          const files =
            reason === "invalid-definition"
              ? [
                  { path: "crew.yaml", content: yaml },
                  { path: "crewmates.yaml", content: CREWMATES_YAML },
                  { path: "brief.md", content: "Build it.\n" },
                ]
              : [
                  { path: "crew.yaml", content: yaml },
                  { path: "crewmates.yaml", content: CREWMATES_YAML },
                  { path: "brief.md", content: "Build it.\n" },
                  { path: "jobs/backend.md", content: "The server.\n" },
                ];
          const error = yield* Effect.flip(home.write("main", files));
          expect(error.reason).toBe(reason);
          expect(yield* home.read("main")).toEqual([]);
        }
      }),
    ),
);

// witness: apps/server/src/zerops/crew/CrewHome.ts | ...current.filter((file) => !incoming.has(file.path)), → ...current.filter((file) => incoming.has(file.path)),
it.effect("CM58: A write of some crew files keeps the crew's other files", () =>
  withHome(
    testTempDir("t3-crew-home-"),
    Effect.gen(function* () {
      const home = yield* CrewHome.CrewHome;
      yield* home.write("main", [
        { path: "crew.yaml", content: CREW_YAML },
        { path: "crewmates.yaml", content: CREWMATES_YAML },
        { path: "brief.md", content: "Build it.\n" },
        { path: "jobs/backend.md", content: "The server.\n" },
      ]);
      const update = yield* Effect.result(
        home.write("main", [{ path: "brief.md", content: "Build it well.\n" }]),
      );
      expect(update._tag).toBe("Success");
      expect(yield* home.read("main")).toEqual([
        { path: "brief.md", content: "Build it well.\n" },
        { path: "crew.yaml", content: CREW_YAML },
        { path: "crewmates.yaml", content: CREWMATES_YAML },
        { path: "jobs/backend.md", content: "The server.\n" },
      ]);
    }),
  ),
);

// witness: apps/server/src/zerops/crew/CrewHome.ts | current.find((file) => file.path === CREWMATES_FILE)?.content, → undefined,
it.effect(
  "CM+1: A crew's write adds its crewmates to the Mate's one crewmates file and keeps those the Mate's other crews seat",
  () =>
    withHome(
      testTempDir("t3-crew-home-"),
      Effect.gen(function* () {
        const home = yield* CrewHome.CrewHome;
        yield* home.write("main", [
          { path: "crew.yaml", content: CREW_YAML },
          { path: "crewmates.yaml", content: CREWMATES_YAML },
          { path: "brief.md", content: "Build it.\n" },
          { path: "jobs/backend.md", content: "The server.\n" },
        ]);
        yield* home.write("fix", [
          { path: "crew.yaml", content: CREW_YAML.replace("backend", "lark") },
          {
            path: "crewmates.yaml",
            content: "crewmates:\n  - handle: lark\n    displayName: Lark\n",
          },
          { path: "brief.md", content: "Fix it.\n" },
          { path: "jobs/lark.md", content: "The fixes.\n" },
        ]);
        expect(yield* home.list).toEqual(["fix", "main"]);
        const main = yield* home.load("main");
        expect(main.issues).toEqual([]);
        expect(main.definition?.members.map((member) => member.displayName)).toEqual(["Backend"]);
        expect((yield* home.load("fix")).definition?.members.map((m) => m.displayName)).toEqual([
          "Lark",
        ]);
      }),
    ),
);
