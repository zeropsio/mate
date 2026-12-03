import { changePressWords, REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops";

export { ZEROPS_CONNECTED_COMPOSER_PLACEHOLDER as COMPOSER_PLACEHOLDER } from "~/composerPlaceholder";
export const PLACE = {
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
} as const;

export const PRESS = {
  accept: changePressWords("accept").label,
  stop: changePressWords("stop").label,
  merge: changePressWords("merge").label,
  release: changePressWords("release").label,
  review: changePressWords("review").label,
  reviewRelease: REVIEW_RELEASE_LABEL,
  releaseVersion: changePressWords("release", { tag: "v0.1.0" }).label,
};

export const ACTS = ["The whole", "The parts", "The result and the goal"] as const;
export const GAINS = [
  "Try your changes before users see them.",
  "Users stay on the last release while you work.",
  "Release when you’re ready.",
] as const;
export const OPENING_LABEL = "From idea to production";
export const TECHNICAL_LABEL = "Technical perspective";

export type ScenePlace = "draft" | "preview" | "production";

type SceneCopy = {
  readonly id: `scene-${number}`;
  readonly act: (typeof ACTS)[number];
  readonly start: number;
  readonly still: number;
  readonly kicker: string | { readonly place: ScenePlace };
  readonly headline: string;
  readonly line?: string;
  readonly technical?: string;
};

const DRAFT_PRIMITIVE = "Each Draft runs in its own sandbox, on its own Git branch.";

/** Start and held frame, in seconds on the same timeline as motion-ladder-film.css. */
export const SCENES: readonly [SceneCopy, ...SceneCopy[]] = [
  {
    id: "scene-1",
    act: "The whole",
    start: 0,
    still: 4,
    kicker: "About 80 seconds",
    headline: "How work flows in Mate.",
    line: "Follow a request from your first Draft to the version your users see.",
  },
  {
    id: "scene-2",
    act: "The whole",
    start: 5,
    still: 12.3,
    kicker: "The whole path",
    headline: "Four places, three presses.",
    line: "Stage is optional. When you have one, it runs the merged code.",
  },
  {
    id: "scene-3",
    act: "The parts",
    start: 13,
    still: 24,
    kicker: { place: "draft" },
    headline: "A Draft is where your Mate works.",
    line: "Send your Mate an idea. It builds a Draft you can try without changing what your users see.",
    technical: DRAFT_PRIMITIVE,
  },
  {
    id: "scene-4",
    act: "The parts",
    start: 25,
    still: 37,
    kicker: { place: "draft" },
    headline: "Try it. Ask for changes until it is right.",
    line: "Open Draft #1 to try it. If you ask for a change, your Mate updates the same Draft.",
    technical: DRAFT_PRIMITIVE,
  },
  {
    id: "scene-5",
    act: "The parts",
    start: 38,
    still: 49,
    kicker: { place: "preview" },
    headline: "Try the accepted change in Preview.",
    line: "Choose Review, then Accept. When Preview is ready, open it or share its address.",
    technical: "Preview runs the development version: what you accepted, in your Mate’s project.",
  },
  {
    id: "scene-6",
    act: "The parts",
    start: 50,
    still: 60.05,
    kicker: { place: "production" },
    headline: "Production is what your users see.",
    line: "Merge adds the change to your app’s code. Release puts it live at your app’s public address.",
    technical:
      "Stage and Production are projects of their own, isolated from your Mate. Your Mate can still read their logs to help when something goes wrong.",
  },
  {
    id: "scene-7",
    act: "The result and the goal",
    start: 65,
    still: 72,
    kicker: "What this gives you",
    headline: "Your app is live. The next change starts in a Draft.",
  },
  {
    id: "scene-8",
    act: "The result and the goal",
    start: 73,
    still: 78,
    kicker: "In short",
    headline: "Four places, three presses.",
    line: "You decide when to release.",
  },
];
