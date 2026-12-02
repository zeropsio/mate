import {
  CHANGE_PLACE_WORDS as PLACE,
  changePressWords,
  REVIEW_RELEASE_LABEL,
} from "@t3tools/client-runtime/zerops";

export { ZEROPS_CONNECTED_COMPOSER_PLACEHOLDER as COMPOSER_PLACEHOLDER } from "~/composerPlaceholder";
export { PLACE };

const merge = changePressWords("merge");
export const MERGE_SENTENCE = merge.sentence;

export const PRESS = {
  accept: changePressWords("accept").label,
  stop: changePressWords("stop").label,
  merge: merge.label,
  release: changePressWords("release").label,
  review: changePressWords("review").label,
  reviewRelease: REVIEW_RELEASE_LABEL,
  releaseVersion: changePressWords("release", { tag: "v0.1.0" }).label,
};

export const ACTS = ["The whole", "The parts", "The result and the goal"] as const;
export const GAINS = [
  "Try it before anyone sees it.",
  "Nothing breaks for your users.",
  "One press to go live.",
] as const;

interface SceneCopy {
  readonly id: `scene-${number}`;
  readonly act: (typeof ACTS)[number];
  readonly start: number;
  readonly still: number;
  readonly kicker: string;
  readonly place?: "draft" | "preview" | "production";
  readonly headline: string;
  readonly line?: string;
  readonly developer?: string;
}

const DRAFT_PRIMITIVE = "Each Draft runs in its own sandbox, on its own Git branch.";
const STAGE_PRIMITIVE = "Stage is a project of its own.";

/** Start and held frame, in seconds on the same timeline as motion-ladder-film.css. */
export const SCENES: readonly [SceneCopy, ...SceneCopy[]] = [
  {
    id: "scene-1",
    act: "The whole",
    start: 0,
    still: 4,
    kicker: "Before you start · about a minute",
    headline: "How work flows in Mate.",
    line: "And how it lets you put your project live simply, once you are happy with it.",
  },
  {
    id: "scene-2",
    act: "The whole",
    start: 5,
    still: 12.3,
    kicker: "The whole path",
    headline: "Four places, three presses.",
    line: "Each press moves your work one place closer to your users.",
    developer: STAGE_PRIMITIVE,
  },
  {
    id: "scene-3",
    act: "The parts",
    start: 13,
    still: 24,
    kicker: PLACE.draft,
    place: "draft",
    headline: "A Draft is where your Mate works.",
    line: "Say what you want and send it. Your Mate builds it in a Draft: nothing you or your users rely on is touched.",
    developer: DRAFT_PRIMITIVE,
  },
  {
    id: "scene-4",
    act: "The parts",
    start: 25,
    still: 37,
    kicker: PLACE.draft,
    place: "draft",
    headline: "Try it. Ask for changes until it is right.",
    line: "The Draft already runs: Open shows it. Not right yet? Tell your Mate what to change. It stays the same draft, #1.",
    developer: DRAFT_PRIMITIVE,
  },
  {
    id: "scene-5",
    act: "The parts",
    start: 38,
    still: 49,
    kicker: PLACE.preview,
    place: "preview",
    headline: "The Preview runs what you accepted.",
    line: "Happy with it? Review, then Accept. Mate builds this version on your Mate’s Preview, at its own address. Share it. Now it is change #1.",
    developer:
      "In your Mate’s project, Preview builds the selected Draft head on top of the main commit pinned for that build.",
  },
  {
    id: "scene-6",
    act: "The parts",
    start: 50,
    still: 60.05,
    kicker: PLACE.production,
    place: "production",
    headline: "Production is what your users see.",
    line: "Merge adds it to your app’s code. Release puts it live for your users, at your app’s public address.",
    developer:
      "On Zerops, Production has its own project, isolated from your Mate. Your Mate can read its logs through HQ.",
  },
  {
    id: "scene-7",
    act: "The result and the goal",
    start: 65,
    still: 72,
    kicker: "What this gives you",
    headline: "Live, and every next change takes the same path.",
    developer: "Production runs the last release until the next one.",
  },
  {
    id: "scene-8",
    act: "The result and the goal",
    start: 73,
    still: 78,
    kicker: "In short",
    headline: "Four places, three presses.",
    line: "You decide when your work moves on.",
    developer: STAGE_PRIMITIVE,
  },
];
