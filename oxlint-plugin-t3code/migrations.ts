/**
 * The refactoring each exception ledger counts down, under its rule's name: `by` is the day its
 * rows must be gone (from then on each is reported like a completed phase's) and `end` the change
 * that removes them. A row's `expires` names its ledger's migration or a finer end within it (a
 * phase, a surface). A ledger with no migration has no row; a row with no end is not an exception
 * but a rule the guard lacks.
 */
export const MIGRATIONS = {
  "flow-renders-only": {
    by: "2027-03-31",
    end: "Each surface renders inside its flow, and the hand-written design pages and their support modules go.",
  },
  "kit-module-shown": {
    by: "2027-01-31",
    end: "The portal gate moves into the kit's popup part, which the kit shows.",
  },
  "no-allowed-fold": {
    by: "2027-06-30",
    end: "Each verdict's readers draw the state its owner exports (HQ read model step 7), and the rule needs no row.",
  },
  "no-failure-to-empty": {
    by: "2027-03-31",
    end: "Each read keeps unreadable apart from empty in its own state, and the rule needs no row.",
  },
  "press-door": {
    by: "2027-01-31",
    end: "Each press reads where it stands from the account's press door (operations.press and operations.actOf), and the rule needs no row.",
  },
  "no-frame-per-tick": {
    by: "2027-01-31",
    end: "Pictures load through one near-view image part, which the rule knows.",
  },
  "no-hand-drawn-box": {
    by: "2027-02-28",
    end: "The face card, the selected band, the drag ghost and the pinned note are kit parts.",
  },
  "no-hand-drawn-rules": {
    by: "2027-02-28",
    end: "The kit's split pane draws the rule between its panes.",
  },
  "no-hand-popup": {
    by: "2027-02-28",
    end: "The kit's drag ghost draws what a drag carries.",
  },
  "no-infinite-motion": {
    by: "2027-02-28",
    end: "A loop that runs while a state holds is a kit motion the rule accepts; the T3 spinners go.",
  },
  "no-legacy-vocabulary": {
    by: "2027-03-31",
    end: "Mobile copy and the internal mode tag take the product's words; the rule names the persisted desktop directory itself.",
  },
  "no-raw-controls": {
    by: "2027-02-28",
    end: "Rendered markdown draws its links and file chips with the kit's link and chip.",
  },
  "no-remote-io-outside-data-layer": {
    by: "2027-06-30",
    end: "The mobile client reads through the client data layer.",
  },
  "no-retired-mechanism": {
    by: "2027-06-30",
    end: "The mobile client reads through the client data layer and the retired readers are deleted.",
  },
  "no-theme-escape-hatches": {
    by: "2027-03-31",
    end: "Vendor icons draw from one vendor-icon module the rule knows; mobile interop and the video stage take theme tokens.",
  },
  "no-unknown-classes": {
    by: "2027-01-31",
    end: "The rule reads every stylesheet the web client imports, MateMark.css included.",
  },
  "owner-map": {
    by: "2027-06-30",
    end: "Every read goes through its concept's owner in ownerMap.ts.",
  },
  "page-title-is-page-header": {
    by: "2027-02-28",
    end: "A page with no header draws its hero title with the kit's hero part, which the rule accepts.",
  },
  "prefer-code-block": {
    by: "2027-02-28",
    end: "Rendered markdown and the run card's item box draw code with the kit's code block.",
  },
  "prefer-item-grounds": {
    by: "2027-02-28",
    end: "The face card and the file chip are kit parts with their own ground.",
  },
  "prefer-marks": {
    by: "2027-02-28",
    end: "Drawn dots, legends and bullets are kit parts the rule knows from marks.",
  },
  "refusal-words": {
    by: "2027-02-28",
    end: "Every code and reason the pinned HQ refuses with has words in hq/refusals.ts, and refusalWords.unworded.json goes.",
  },
  "stored-state-owner": {
    by: "2027-03-31",
    end: "Each stored key is written and read by its one owner module, and the storage adapters go.",
  },
  "surface-in-flow": {
    by: "2027-01-31",
    end: "Coordinators that draw nothing leave the surface tree for the app's wiring.",
  },
} as const satisfies Record<string, { readonly by: string; readonly end: string }>;

/** The migrations whose day has come on `today` (YYYY-MM-DD). */
export const endedMigrations = (today: string): ReadonlyArray<string> =>
  Object.entries(MIGRATIONS)
    .filter(([, migration]) => migration.by <= today)
    .map(([id]) => id);
