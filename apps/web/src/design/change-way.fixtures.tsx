/**
 * One change along its whole way, as HQ answers each step for its author (`changes/standing/say.go`:
 * its word, its offers in their order, the press it seats). Every surface of a step is drawn from
 * that one record, so a press that moves, leaves or changes its name between them shows.
 */
import { handCheck } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import {
  CHANGE_SHEET_KIT,
  changeSheetKit,
  type ChangeSheetKit,
  type ChangeSheetKitState,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import { changeSheetOf } from "@t3tools/client-runtime/data/changeSheet";
import type { ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";
import { HQ_SAYS } from "@t3tools/client-runtime/zerops/standingLiterals";
import type { ProcessReader, WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { ReactElement } from "react";

import { organizationEvidence } from "./add-mate.fixtures";
import type states from "./change-way.states";
import type { EvidenceFixture } from "./mount";
import { NOW } from "./time.fixtures";
import { FOOTER_WORK, SHEET_LARK } from "./work-sheet-kit.fixtures";
import { workSheetFixtures } from "./work-sheet.fixtures";
import { dana, lark, readerAt } from "./work.fixtures";

const REQUEST = "Tidy the footer links";

type Step = (typeof states.states)[number]["id"];
type Said = NonNullable<HqChange["said"]>;
type Act = Said["may"][number]["act"];

export type ChangeWayProps = {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly links: ChangeCardLinks | undefined;
  readonly number: number | undefined;
  /** Its request while it has no Draft; then the sheet is the request's own. */
  readonly request?: string;
  readonly sheet: ReactElement | ChangeSheetKit;
};

const kit = (id: string): ChangeSheetKitState => CHANGE_SHEET_KIT.find((one) => one.id === id)!;

const runs = (place: "draft" | "preview"): ChangeCardLinks => ({
  kind: "copy",
  place,
  parts: [
    {
      key: "webc7",
      name: "web",
      mark: "running",
      words: "Running",
      changed: true,
      address: {
        url: "https://webc7-a001.prg1.zerops.app",
        host: "webc7-a001.prg1.zerops.app",
        groupId: "kit-app",
        mateProjectId: "kit-mate",
      },
    },
  ],
});

/** HQ's words, with the one it says of a Draft whose last check failed. */
const WORDS = {
  ...HQ_SAYS,
  "ready-after-failure": {
    label: "Ready to accept",
    line: "The Mate changed it after the check failed.",
    tone: "neutral",
    moving: false,
  },
} as const;
const FAILED = handCheck("failed", "build", false, "Check failed");
const PASSED = handCheck("passed", "passed", false, "Passed");

function step({
  from,
  word,
  may,
  seat = null,
  not,
  place,
  atWork,
  build,
}: {
  /** The kit's state of the same standing. */
  readonly from: string;
  readonly word: keyof typeof WORDS;
  /** HQ's offers in its order, without Review. */
  readonly may: ReadonlyArray<Act>;
  readonly seat?: Act | null;
  /** A press HQ dims, and why. */
  readonly not?: { readonly act: Act; readonly why: string; readonly line: string };
  readonly place: "draft" | "preview";
  /** Its Mate works on it, and what HQ waits for it to do. */
  readonly atWork?: "describe" | "merge-main";
  /** The check it shows, in place of the kit state's. */
  readonly build?: "failed" | "passed" | "none";
}): ChangeWayProps {
  const state = kit(from);
  const links = runs(place);
  const read = changeSheetKit(
    { ...state, links, ...(atWork === undefined ? {} : { atWork: true as const }) },
    {
      face: SHEET_LARK,
      work: { ...FOOTER_WORK, files: FOOTER_WORK.files.files, build: undefined },
    },
  );
  const given = read.detail.change;
  const said = {
    ...given.said!,
    seat: seat as Said["seat"],
    now: { ...given.said!.now, word, ...WORDS[word] },
    may: [...may, "review" as const].map((act) =>
      act === not?.act
        ? { act, not: not.why, line: not.line }
        : act === "review"
          ? { act }
          : { act, basis: act },
    ) as unknown as Said["may"],
  };
  const { previewBuild: shown, ...rest } = given;
  const accept = { ...kitBuild(from), number: given.number };
  const previewBuild =
    build === undefined
      ? (shown ?? undefined)
      : build === "none"
        ? undefined
        : {
            ...accept,
            state: build,
            check: build === "failed" ? FAILED : PASSED,
          };
  const detail = {
    ...read.detail,
    change: {
      ...rest,
      ...(rest.work == null ? {} : { work: { ...rest.work, title: REQUEST } }),
      said,
      // A press HQ dims is no right the reader has.
      may: [...may.filter((act) => act !== not?.act), "review" as const] as HqChange["may"],
      ...(atWork === undefined ? {} : { next: { who: "mate" as const, move: atWork } }),
      ...(previewBuild === undefined ? {} : { previewBuild }),
    } as HqChange,
  };
  const sheet = { ...read, detail, confirmsDrop: undefined };
  const verdict = changeSheetOf(detail, read.sources, {
    selectedVersion: undefined,
    viewerId: read.viewerId,
    now: NOW,
    clock: readerAt("16:40").clock,
    watching: false,
    asksMate: true,
    asksChange: true,
    canViewBase: true,
    moved: false,
    merging: false,
    builtMs: undefined,
  });
  return {
    process: verdict.process!,
    reader: verdict.reader,
    links,
    number: FOOTER_WORK.number,
    sheet,
  };
}

/** The kit's own check of a state, or the Accept's where it has none. */
const kitBuild = (from: string): NonNullable<HqChange["previewBuild"]> =>
  changeSheetKit(kit(from)).detail.change.previewBuild ??
  changeSheetKit(kit("B-failed")).detail.change.previewBuild!;

const MAKING: ChangeWayProps = {
  process: {
    process: "work",
    mate: lark,
    owner: dana,
    at: "building",
    tookMs: 64_000,
    maySendBack: true,
  },
  reader: readerAt("16:40"),
  links: undefined,
  number: undefined,
  request: REQUEST,
  sheet: (workSheetFixtures["making-request-short"] as unknown as { sheet: ReactElement }).sheet,
};

/** What HQ offers the author of a Draft and of a change, step by step (`mate_standings_test.go`). */
const WAY: Readonly<Record<Step, ChangeWayProps>> = {
  making: MAKING,
  ready: step({
    from: "B-ready",
    word: "ready",
    seat: "accept",
    may: ["accept", "send-back", "drop"],
    place: "draft",
  }),
  checking: step({
    from: "B-accepting",
    word: "checking",
    seat: "stop",
    may: ["stop", "send-back", "drop"],
    place: "draft",
  }),
  failed: step({
    from: "B-failed",
    word: "failed-people",
    seat: "send-back",
    may: ["send-back", "accept", "drop"],
    place: "draft",
  }),
  fixing: step({
    from: "B-failed",
    word: "failed-mate",
    seat: "send-back",
    may: ["send-back", "accept", "drop"],
    place: "draft",
    atWork: "describe",
  }),
  "ready-again": step({
    from: "B-ready",
    word: "ready-after-failure",
    seat: "accept",
    may: ["accept", "send-back", "drop"],
    place: "draft",
  }),
  "checking-again": step({
    from: "B-accepting",
    word: "checking",
    seat: "stop",
    may: ["stop", "send-back", "drop"],
    place: "draft",
  }),
  mergeable: step({
    from: "B-drop-change",
    word: "mergeable",
    seat: "merge",
    may: ["merge", "send-back", "drop"],
    place: "preview",
    build: "passed",
  }),
  merging: step({ from: "B-merging", word: "merging", may: [], place: "preview", build: "passed" }),
  merged: step({ from: "B-merged", word: "merged", may: [], place: "preview", build: "passed" }),
  clash: step({
    from: "B-ready",
    word: "clash-people",
    seat: "send-back",
    may: ["send-back", "accept", "drop"],
    place: "draft",
  }),
  "clash-fixing": step({
    from: "B-ready",
    word: "clash-mate",
    seat: "accept",
    may: ["accept", "send-back", "drop"],
    not: { act: "accept", why: "mate-repairs", line: "The Mate is bringing in the merged code." },
    place: "draft",
    atWork: "merge-main",
  }),
  "waits-base": step({
    from: "B-base-first",
    word: "waits-base",
    may: [],
    place: "preview",
    build: "passed",
  }),
  "waits-merger": step({
    from: "B-mergeable-other",
    word: "mergeable-others",
    seat: "ask",
    may: ["ask", "send-back"],
    place: "preview",
    build: "passed",
  }),
  "asked-merger": step({
    from: "B-asked-merger",
    word: "asked-by-you",
    seat: "take-back",
    may: ["take-back", "send-back"],
    place: "preview",
    build: "passed",
  }),
};

/** An address opens beside the conversation through the viewer's session. */
const SIGNED_IN = { viewer: organizationEvidence.viewer };

export const changeWayFixtures = Object.fromEntries(
  Object.entries(WAY).map(([id, props]) => [
    id,
    { kind: "evidence" as const, evidence: SIGNED_IN, props },
  ]),
) as Readonly<Record<Step, EvidenceFixture<ChangeWayProps>>>;
