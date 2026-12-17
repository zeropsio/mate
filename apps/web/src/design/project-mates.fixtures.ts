/**
 * The Mates tab's answers for the design flow: each record's `mateCards` as the answer types say
 * them, from the production projects read on 2026-12-09.
 */
import type { MateCardRead, MateCardState } from "@t3tools/client-runtime/data/mateCard";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

export interface MateCardFixture {
  readonly name: string;
  readonly face: { readonly tint: MateTintId; readonly shape: MateShapeId };
  readonly card: MateCardRead;
  readonly state: MateCardState;
  /** Its stopped operation's End and Continue, as HQ offers them. */
  readonly operation?: boolean;
}

export interface MatesRecord {
  readonly cards: ReadonlyArray<MateCardFixture>;
  readonly whoseTogether: string | undefined;
  /** `addMateDoor` offers Add a Mate. */
  readonly add: boolean;
}

const WORK = { work: true, operate: false } as const;
export const OPERATE = { work: true, operate: true } as const;
const READ = { work: false, operate: false } as const;

export const RUNNING: MateCardState = {
  word: "Running",
  tone: "success",
  cause: undefined,
  fix: undefined,
};

export function mate(
  name: string,
  tint: MateTintId,
  shape: MateShapeId,
  card: Partial<MateCardRead>,
  state: MateCardState = RUNNING,
): MateCardFixture {
  const key = name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-");
  return {
    name,
    face: { tint, shape },
    state,
    card: {
      key,
      projectId: `${key}-project`,
      whose: undefined,
      automated: false,
      opens: true,
      work: "No Draft open",
      costCents: undefined,
      reach: WORK,
      operator: undefined,
      ...card,
    },
  };
}

const workStopped = (cause: string, offered: boolean): MateCardState => ({
  word: "Work stopped",
  tone: "danger",
  cause,
  fix: {
    verb: "restart",
    label: "Restart",
    offered,
    who: offered ? undefined : "A Developer, Admin or Owner fixes it",
  },
});

const mateweb: MatesRecord = {
  whoseTogether: undefined,
  add: true,
  cards: [
    mate("Bex", "coral", "pentagon", {
      whose: "Marta’s",
      work: "#86 Project page: Publishing, Previews, Mates and Access redesign",
      costCents: 4462,
    }),
    mate("R2-D2", "sky", "squircle", {
      whose: "Yours",
      work: "#69 Design kit pages scroll; the kit shows a two-paragraph thought",
      costCents: 5526,
      reach: OPERATE,
    }),
    mate("Fia", "sky", "gem", { whose: "Alex’s", costCents: 8068 }),
    mate("Flo", "coral", "pentagon", { whose: "Alex’s", costCents: 2479 }),
    mate("Uxui", "olive", "clover", { whose: "Ivan’s", costCents: 1944 }),
    mate(
      "Dax",
      "olive",
      "clover",
      { whose: "Jan Saidl’s", costCents: 1153 },
      workStopped("Dax restarted and lost its work in progress", true),
    ),
  ],
};

const p2team: MatesRecord = {
  whoseTogether: undefined,
  add: true,
  cards: [
    mate("Dispo", "amber", "squircle", {
      whose: "Nobody’s",
      work: "#7 Add the FAQ page",
      costCents: 199,
    }),
    mate("RW", "sky", "gem", { whose: "Yours", costCents: 200, reach: OPERATE }),
    mate(
      "Auto",
      "slate",
      "clover",
      {
        whose: "Automated",
        automated: true,
        work: "#1 Add a footer with the year",
        costCents: 198,
      },
      {
        word: "Work stopped",
        tone: "danger",
        cause: "Out of credit",
        fix: {
          verb: "topUp",
          label: "Top up credit",
          offered: false,
          who: "An Owner or Admin fixes it",
        },
      },
    ),
    {
      ...mate(
        "Git",
        "olive",
        "gem",
        { whose: "Yours", costCents: 0, reach: OPERATE },
        {
          word: "Running",
          tone: "success",
          cause: "Moving stopped: your Zerops sign-in ran out",
          fix: undefined,
        },
      ),
      operation: true,
    },
    mate(
      "P2git",
      "violet",
      "pentagon",
      { whose: "Yours", costCents: 201, reach: OPERATE, operator: "you" },
      {
        word: "No agent signed in",
        tone: "warning",
        cause: undefined,
        fix: { verb: "signIn", label: "Sign in", offered: true, who: undefined },
      },
    ),
  ],
};

const MANY = [
  "Tam",
  "Bex",
  "R2-D2",
  "Fia",
  "Flo",
  "Uxui",
  "Dax",
  "Toby",
  "Lux",
  "Gael",
  "Mira",
  "Ines",
] as const;
const TINTS: ReadonlyArray<MateTintId> = ["sky", "coral", "olive", "amber", "violet", "slate"];
const SHAPES: ReadonlyArray<MateShapeId> = ["squircle", "pentagon", "gem", "clover"];
const STOPPED: MateCardState = {
  word: "Stopped",
  tone: "neutral",
  cause: undefined,
  fix: { verb: "start", label: "Start", offered: true, who: undefined },
};

const many: MatesRecord = {
  whoseTogether: "All yours",
  add: true,
  cards: MANY.map((name, index) =>
    mate(
      name,
      TINTS[index % TINTS.length]!,
      SHAPES[index % SHAPES.length]!,
      {
        work:
          index % 3 === 0
            ? `#${40 + index} Make the pricing page read on a phone`
            : "No Draft open",
        costCents: 150 + index * 37,
        reach: OPERATE,
        operator: "you",
      },
      index === 4
        ? STOPPED
        : index === 7
          ? workStopped("Toby restarted and lost its work in progress", true)
          : RUNNING,
    ),
  ),
};

/** xyz as a Reader sees it: whose each is, no fix offered, who fixes it said on its page. */
const xyzReader: MatesRecord = {
  whoseTogether: undefined,
  add: false,
  cards: [
    mate("Mira", "violet", "gem", { whose: "Alex’s", reach: READ, costCents: 312 }),
    mate("Ada", "sky", "squircle", { whose: "Viktor’s", reach: READ, costCents: 264 }),
    mate(
      "Emil",
      "amber",
      "clover",
      { whose: "Ivan’s", reach: READ, costCents: 98 },
      workStopped("Emil restarted and lost its work in progress", false),
    ),
  ],
};

/** p2-empty: no Mate yet, only the door to add one. */
const p2empty: MatesRecord = { whoseTogether: undefined, add: true, cards: [] };

export const matesFixtures = {
  mateweb,
  p2empty,
  p2team,
  many,
  "xyz-reader": xyzReader,
} as const satisfies Readonly<Record<string, MatesRecord>>;

export type MatesRecordKey = keyof typeof matesFixtures;
