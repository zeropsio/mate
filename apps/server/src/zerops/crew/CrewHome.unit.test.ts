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
  "CM78: A crew's write adds its crewmates to the Mate's one crewmates file and keeps those the Mate's other crews seat",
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

// witness: apps/server/src/zerops/crew/CrewHome.ts |       for (const member of parsed.definition.members) seated.add(member.handle); →       for (const member of parsed.definition.members.slice(1)) seated.add(member.handle);
it.effect(
  "CM83: Once a crew is removed, the Mate's crewmates file keeps only the crewmates some crew still seats and says whom it dropped; with nobody to drop it is left as it is",
  () =>
    withHome(
      testTempDir("t3-crew-home-"),
      Effect.gen(function* () {
        const home = yield* CrewHome.CrewHome;
        const job = (handle: string) => ({ path: `jobs/${handle}.md`, content: "Its part.\n" });
        // Two crews: "main" seats Backend and Lark, "fix" seats Lark and Wren.
        yield* home.write("main", [
          { path: "crew.yaml", content: `${CREW_YAML}  - handle: lark\n    host: appdev\n` },
          {
            path: "crewmates.yaml",
            content: `${CREWMATES_YAML}  - handle: lark\n    displayName: Lark\n`,
          },
          { path: "brief.md", content: "Build it.\n" },
          job("backend"),
          job("lark"),
        ]);
        yield* home.write("fix", [
          {
            path: "crew.yaml",
            content: CREW_YAML.replace("backend", "lark") + "  - handle: wren\n    host: appdev\n",
          },
          {
            path: "crewmates.yaml",
            content:
              "crewmates:\n  - handle: lark\n    displayName: Lark\n  - handle: wren\n    displayName: Wren\n",
          },
          { path: "brief.md", content: "Fix it.\n" },
          job("lark"),
          job("wren"),
        ]);
        expect(yield* home.prune).toEqual([]);
        yield* home.remove("main");
        expect(yield* home.prune).toEqual(["backend"]);
        expect((yield* home.load("fix")).definition?.members.map((m) => m.displayName)).toEqual([
          "Lark",
          "Wren",
        ]);
        expect(
          (yield* home.read("fix")).find((file) => file.path === "crewmates.yaml")?.content,
        ).not.toContain("backend");
      }),
    ),
);

// witness: apps/server/src/zerops/crew/CrewHome.ts | if (!used.has(id)) return id; → return id;
it("CM-CREWID: A new crew takes main first, then the first crew<n> from 2 that no crew's home or engine record holds, so a removed crew's id is never given again; breaks: a new crew picks up a removed crew's record and starts mid-history", () => {
  expect([
    CrewHome.nextCrewId(new Set()),
    CrewHome.nextCrewId(new Set(["main"])),
    CrewHome.nextCrewId(new Set(["main", "crew2", "crew3"])),
    CrewHome.nextCrewId(new Set(["main", "crew3"])),
  ]).toEqual(["main", "crew2", "crew4", "crew2"]);
});
