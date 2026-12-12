import { renderCrewHome, type CrewDefinition } from "@t3tools/shared/crewHome";
import { expect, it } from "vite-plus/test";

import { crewHomeWritten } from "./crewHome";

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
