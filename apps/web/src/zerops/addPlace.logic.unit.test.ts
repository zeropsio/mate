import { describe, expect, it } from "vite-plus/test";

import {
  ADD_STAGE_WORDS,
  placeCreates,
  PUT_LIVE_WORDS,
  putLiveSetupWords,
  stageFacts,
  stageOpenedBy,
  stageShows,
} from "./addPlace.logic";
import { NEW_STAGE_DRAFT } from "./stage.logic";

describe("addPlace.logic", () => {
  // witness: apps/web/src/zerops/addPlace.logic.ts | ...(input.costs === "" ? [] : [{ label: "Costs", value: input.costs }]), → ...[{ label: "Costs", value: input.costs }],
  it("CDS-ADD-PLACE-FACTS: The Stage dialog says as facts what the press makes: what it shows and when it updates, who opens it, the Zerops project and its services, what it costs; a fact still read holds its room; breaks: the face asks a choice that has a default, or says a service the press does not make", () => {
    const facts = stageFacts({
      project: "txt",
      draft: { ...NEW_STAGE_DRAFT, name: "Stage" },
      zeropsName: "txt-stage",
      creates: [
        { hostname: "app", kind: "Bun 1.4" },
        { hostname: "db", kind: "PostgreSQL 18" },
      ],
      costs: "3 running copies · free Lightweight package",
      chosen: undefined,
      nameProblem: undefined,
    });
    expect(facts.map(({ label }) => label)).toEqual(["Shows", "Who opens it", "Creates", "Costs"]);
    expect(facts[0]?.value).toBe("main, updated on every push");
    expect(facts[2]?.value).toBe("Zerops project txt-stage with app, db");
    const reading = stageFacts({
      project: "txt",
      draft: NEW_STAGE_DRAFT,
      zeropsName: "txt-stage",
      creates: undefined,
      costs: "",
      chosen: undefined,
      nameProblem: undefined,
    });
    expect(reading.find(({ label }) => label === "Creates")?.value).toBeUndefined();
    expect(reading.some(({ label }) => label === "Costs")).toBe(false);
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | return `${from}, ${draft.rule === "every-push" ? "updated on every push" : "updated only when you press Update"}`; → return `${from}, updated on every push`;
  it("CDS-ADD-PLACE-OPTIONS: What Options changes rewrites the fact above it: a branch only manually, a changed list of who opens it, its own Mate; breaks: the face still says main on every push after the branch was chosen", () => {
    expect(stageShows({ source: "branch", branch: "release", rule: "manual" })).toBe(
      "the release branch, updated only when you press Update",
    );
    expect(stageOpenedBy("txt", 2)).toBe("The people chosen under Options");
    expect(stageOpenedBy("txt", undefined)).toBe("Everyone on txt, at their level there");
    expect(placeCreates("txt", [])).toBe("Zerops project txt");
    const own = stageFacts({
      project: "txt",
      draft: { ...NEW_STAGE_DRAFT, ownMate: true },
      zeropsName: undefined,
      creates: undefined,
      costs: undefined,
      chosen: undefined,
      nameProblem: undefined,
    });
    expect(own.map(({ label }) => label)).toContain("Its Mate");
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | input.nameProblem === undefined → true
  it("CDS-ADD-PLACE-NAME: Creates follows the typed name: while the name cannot be sent it names no Zerops project; breaks: a taken name 'Stage' says Creates 'txt - Stage 2', a project the press never makes", () => {
    const facts = stageFacts({
      project: "txt",
      draft: { ...NEW_STAGE_DRAFT, name: "Stage" },
      zeropsName: "txt - Stage 2",
      creates: [{ hostname: "app", kind: "Bun 1.4" }],
      costs: "",
      chosen: undefined,
      nameProblem: "This project already has Stage.",
    });
    expect(facts.find(({ label }) => label === "Creates")?.value).toBe(
      ADD_STAGE_WORDS.createsUnnamed,
    );
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | if (setup === "absent") return PUT_LIVE_WORDS.createsAbsent; → if (setup === "absent") return undefined;
  it("CDS-ADD-PLACE-UNMERGED: Put it live with no setup file on main says why it names nothing, never a fact still being read; breaks: nothing merged draws Creates and Costs as loading bars forever", () => {
    expect(putLiveSetupWords("absent")).toBe(PUT_LIVE_WORDS.createsAbsent);
    expect(putLiveSetupWords("unreadable")).toBe(PUT_LIVE_WORDS.createsUnreadable);
    expect(putLiveSetupWords("loading")).toBeUndefined();
    expect(putLiveSetupWords("present")).toBeUndefined();
  });
});
