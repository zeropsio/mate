import { describe, expect, it } from "vite-plus/test";

import {
  ADD_STAGE_WORDS,
  placeCreates,
  putLiveSays,
  stageDialogLine,
  stageOpenedBy,
  stageOptionsChanged,
  stageSays,
} from "./addPlace.logic";
import { SETUP_UNREADABLE, setupReread } from "./addStage.logic";
import { NEW_STAGE_DRAFT } from "./stage.logic";

const STAGE_CALM = {
  sending: false,
  refused: undefined,
  gitOnly: false,
  findings: false,
  limit: false,
  setupMissing: false,
  field: undefined,
  hold: undefined,
  stopped: false,
} as const;

const LIVE_CALM = {
  sending: false,
  ahead: false,
  otherWays: true,
  way: "zerops",
  findings: false,
  limit: false,
  hold: undefined,
  lost: undefined,
  stopped: false,
} as const;

describe("addPlace.logic", () => {
  // witness: apps/web/src/zerops/addPlace.logic.ts | if (notice !== undefined) return { notice, foot: NONE }; → if (notice !== undefined) return { notice, foot: { kind: "reason", words: "x" } };
  it("CDS-ADD-PLACE-ONCE: Why Add a Stage waits is said once: a notice above leaves the footer empty, else one footer line for the field or the hold; breaks: the limit's Alert and a footer line say the same thing twice", () => {
    expect(stageSays({ ...STAGE_CALM, limit: true, hold: "Waits." })).toEqual({
      notice: "limit",
      foot: { kind: "none" },
    });
    expect(stageSays({ ...STAGE_CALM, setupMissing: true }).notice).toBe("setup-missing");
    expect(stageSays({ ...STAGE_CALM, gitOnly: true, findings: true }).notice).toBe("git-only");
    expect(stageSays({ ...STAGE_CALM, field: "name-taken" }).foot).toEqual({
      kind: "reason",
      words: ADD_STAGE_WORDS.waitsFreeName,
    });
    expect(stageSays({ ...STAGE_CALM, field: "branch", hold: "Reading…" }).foot).toEqual({
      kind: "reason",
      words: ADD_STAGE_WORDS.waitsBranch,
    });
    expect(stageSays({ ...STAGE_CALM, hold: "Reading…" }).foot).toEqual({
      kind: "reason",
      words: "Reading…",
    });
    expect(stageSays({ ...STAGE_CALM, refused: "No.", limit: true })).toEqual({
      notice: undefined,
      foot: { kind: "refused", words: "No." },
    });
    expect(stageSays({ ...STAGE_CALM, stopped: true }).foot).toEqual({ kind: "stopped" });
    expect(stageSays({ ...STAGE_CALM, sending: true, field: "name" }).foot).toEqual({
      kind: "none",
    });
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | if (input.ahead) return { notice: undefined, foot: NONE }; → if (input.ahead) return { notice: undefined, foot: { kind: "reason", words: "x" } };
  it("CDS-ADD-PLACE-WAYS: While steps stand ahead of Put live they alone say why, whatever else holds it, and each hold is said once; breaks: a person with nothing merged reads a hold they can do nothing about beside the step that is theirs", () => {
    expect(putLiveSays({ ...LIVE_CALM, ahead: true, hold: "x", findings: true })).toEqual({
      notice: undefined,
      foot: { kind: "none" },
    });
    expect(putLiveSays({ ...LIVE_CALM, findings: true }).notice).toBe("findings");
    expect(putLiveSays({ ...LIVE_CALM, hold: "Checking…" }).foot).toEqual({
      kind: "reason",
      words: "Checking…",
    });
  });

  // witness: apps/web/src/zerops/addStage.logic.ts | hold === SETUP_UNREADABLE → hold === undefined
  it("CDS-ADD-PLACE-REREAD: Setup files that cannot be read are said with a press that reads them again, by a Stage and by Put live alike, and no other hold has one; breaks: a person stands before a grey press with no way on", () => {
    const reread = () => {};
    const recipe = { reread, rereading: false };
    const again = setupReread(SETUP_UNREADABLE, recipe);
    const foot = {
      kind: "reason",
      words: SETUP_UNREADABLE,
      again: { press: reread, busy: false },
    };
    expect(stageSays({ ...STAGE_CALM, hold: SETUP_UNREADABLE, again }).foot).toEqual(foot);
    expect(putLiveSays({ ...LIVE_CALM, hold: SETUP_UNREADABLE, again }).foot).toEqual(foot);
    expect(setupReread(SETUP_UNREADABLE, { reread, rereading: true })?.busy).toBe(true);
    expect(setupReread("Reading how the project runs…", recipe)).toBeUndefined();
    expect(setupReread(undefined, recipe)).toBeUndefined();
    // The field that holds the press is the person's to mend: the read is not said there.
    expect(stageSays({ ...STAGE_CALM, field: "name", hold: SETUP_UNREADABLE, again }).foot).toEqual(
      {
        kind: "reason",
        words: ADD_STAGE_WORDS.waitsName,
      },
    );
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | foot: { kind: "refused", words: input.lost } → foot: NONE
  it("CDS-PUT-LIVE-LOST: A Put live whose answer was lost says so beside its press, and says why instead while something holds that press; breaks: the sheet falls silent over a start HQ may have taken, or a held press reads as free", () => {
    expect(putLiveSays({ ...LIVE_CALM, lost: "Lost." }).foot).toEqual({
      kind: "refused",
      words: "Lost.",
    });
    expect(putLiveSays({ ...LIVE_CALM, lost: "Lost.", hold: "Checking…" }).foot).toEqual({
      kind: "reason",
      words: "Checking…",
    });
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | return changed.length === 0 ? undefined : changed.join(", "); → return changed.join(", ");
  it("CDS-ADD-PLACE-OPTIONS: Defaults stay silent and a change speaks: More options names only what differs, the line names the branch shown, who opens it says when the list was changed; breaks: the trigger reads 'main, every push' for a Stage nobody changed", () => {
    expect(stageOptionsChanged(NEW_STAGE_DRAFT)).toBeUndefined();
    expect(
      stageOptionsChanged({ source: "branch", branch: "release", rule: "manual", ownMate: true }),
    ).toBe("release branch, only manually, its own Mate");
    expect(stageDialogLine("txt", NEW_STAGE_DRAFT)).toBe(
      "txt at its own lasting address, showing main.",
    );
    expect(stageDialogLine("txt", { source: "branch", branch: " demo " })).toBe(
      "txt at its own lasting address, showing the demo branch.",
    );
    expect(stageOpenedBy("txt", false)).toBe("Everyone on txt");
    expect(stageOpenedBy("txt", true)).toBe("Only the people you chose");
  });

  // witness: apps/web/src/zerops/addPlace.logic.ts | const kinds = [...new Set(creates.map(({ kind }) => kind))]; → const kinds = creates.map(({ hostname }) => hostname);
  it("CDS-ADD-PLACE-CREATES: What the press creates is said by kind, each once, and nothing while it is read; breaks: the dialog names hostnames 'app, db' the person never chose", () => {
    expect(
      placeCreates("txt - Stage", [
        { hostname: "app", kind: "Bun 1.4" },
        { hostname: "worker", kind: "Bun 1.4" },
        { hostname: "db", kind: "PostgreSQL 18" },
      ]),
    ).toBe("Zerops project txt - Stage with Bun 1.4, PostgreSQL 18");
    expect(placeCreates("txt", [])).toBe("Zerops project txt");
    expect(placeCreates(undefined, [])).toBeUndefined();
    expect(placeCreates("txt", undefined)).toBeUndefined();
  });
});
