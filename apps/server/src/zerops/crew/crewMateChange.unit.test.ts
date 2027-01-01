import { expect, it } from "vite-plus/test";

import { changedCrew } from "./crewMateChange.ts";
import { home, lead, reader, writer } from "./engine/testing/crewDecideFixture.ts";

const crew = home(
  lead(),
  writer("backend", { pool: "apppool", host: "apppool-1", leaseId: "lease-1", pinned: true }),
  reader("reviewer"),
);

// witness: apps/server/src/zerops/crew/crewMateChange.ts | const { leaseId: _lease, tint: _tint, → const { tint: _tint,
it("CM-CHANGEADDS: A crewmate added like a builder takes its pool and check, and never its leased copy; breaks: two builders write in one copy", () => {
  const changed = changedCrew(crew, [], {
    verb: "change",
    crewmate: "Nová Ada",
    like: "backend",
    job: "The admin pages.",
  });
  const added = changed.kind === "definition" ? changed.definition.members.at(-1) : undefined;
  expect([
    added?.handle,
    added?.displayName,
    added?.pool,
    added?.check,
    added?.host,
    added?.leaseId,
  ]).toEqual(["nova-ada", "Nová Ada", "apppool", "npm test", undefined, undefined]);
});

// witness: apps/server/src/zerops/crew/crewMateChange.ts | change.check !== undefined && member.kind !== "writer" → change.check !== undefined && member.kind === "writer"
it("CM-CHANGEREFUSED: A change the crew cannot take is refused: somebody it has not, a check for a reviewer, a second lead, and nothing to change; breaks: the Mate says it changed the crew and nothing did", () => {
  const kinds = [
    { crewmate: "nobody", check: "npm test" },
    { crewmate: "reviewer", check: "npm test" },
    { crewmate: "Second", like: "lead", job: "Leads." },
    { crewmate: "backend" },
  ].map((change) => changedCrew(crew, [], { verb: "change", ...change }).kind);
  expect(kinds).toEqual(["refused", "refused", "refused", "refused"]);
});
