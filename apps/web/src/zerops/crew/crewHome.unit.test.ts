import { renderCrewHome, type CrewDefinition } from "@t3tools/shared/crewHome";
import { expect, it } from "vite-plus/test";

import { crewHomeWritten, crewmateSeated, withMember } from "./crewHome";

const blank: CrewDefinition = {
  crew: "crew",
  name: "New crew",
  brief: { title: "New brief", text: "Describe it.\n", doneWhen: [] },
  members: [],
};

// witness: apps/web/src/zerops/crew/crewHome.ts | !home.read ? null : → false ? null :
it("CW-HOME-READ: An editor's save writes nothing while the crew's files are not read, every file for a home never written, else only the files it touched; breaks: a press before the read put a blank crew over the standing one", () => {
  const touched = ["crew.yaml"];
  expect(crewHomeWritten({ read: false, written: false }, blank, touched)).toBeNull();
  expect(crewHomeWritten({ read: true, written: false }, blank, touched)).toEqual(
    renderCrewHome(blank).map((file) => file.path),
  );
  expect(crewHomeWritten({ read: true, written: true }, blank, touched)).toEqual(touched);
});

// witness: apps/web/src/zerops/crew/crewHome.ts |   const next = before?.kind === "writer" ? spec : withPlaceCommands(definition, spec); →   const next = spec;
it("CW-HOME-PLACE: A builder added to a crew takes the setup and the check of the builders in its place, and none where nobody builds there yet; breaks: its copy starts without its dependencies and a break it lands goes unnoticed", () => {
  const joins = (handle: string, pool: string) =>
    crewmateSeated({ handle, displayName: handle, login: "claudeAgent" }, "writer", {
      devHosts: [],
      pools: [pool],
    });
  const sol = { ...joins("sol", "apppool"), setup: "npm ci", check: "npm run build" };
  const crew = { ...blank, members: [sol] };
  const added = (pool: string) => {
    const pip = withMember(crew, null, joins("pip", pool)).members.at(-1);
    return [pip?.handle, pip?.setup, pip?.check];
  };
  expect([added("apppool"), added("webpool")]).toEqual([
    ["pip", "npm ci", "npm run build"],
    ["pip", undefined, undefined],
  ]);
});
