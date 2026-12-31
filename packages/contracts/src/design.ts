/**
 * Designs: folders of screens, drawn on the side panel's canvas.
 *
 * A design is the project's: the folder `design/<name>` of its setup repository, beside the files
 * its environments are made from, saved there by whichever Mate has it open. Each screen is one
 * HTML file, so a coding agent writes it with its own file tools and git merges it like any code.
 * The files are the only record: nothing here stores a copy. Which files mean what is
 * `@t3tools/shared/design/format`.
 */
import * as Schema from "effect/Schema";

import { NonNegativeInt, PositiveInt, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** The most text one design file carries; a larger one is listed in `skipped`, never cut. */
export const DESIGN_FILE_MAX_BYTES = 1024 * 1024;
/** The most bytes of one picture or font put into a design. */
export const DESIGN_ASSET_MAX_BYTES = 10 * 1024 * 1024;

/** A design's folder, relative to the Mate's workspace: `app-designs/design/checkout`. */
export const DesignPath = TrimmedNonEmptyString.check(Schema.isMaxLength(512));
export type DesignPath = typeof DesignPath.Type;

/** A file of a design, relative to its folder: `home.html`, `parts/button.html`. */
export const DesignFileName = TrimmedNonEmptyString.check(Schema.isMaxLength(256));
export type DesignFileName = typeof DesignFileName.Type;

/** An element's, a token's or an entry's id, kept beside a file's text (SAVES-OPS.md §1). */
const DesignId = Schema.String.check(Schema.isMaxLength(512));

/** What a person is called, as their client says it: words for git, never who they are. */
const DesignWriterName = TrimmedNonEmptyString.check(Schema.isMaxLength(120));

/** Who drew: a person by their Zerops user ID, a Mate by its project's, and the name they had then. */
export const DesignBy = Schema.Struct({
  kind: Schema.Literals(["person", "mate"]),
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  /** A person's: the Mate it came through, by its project id (one person may sit at two). */
  mate: Schema.optionalKey(TrimmedNonEmptyString),
});
export type DesignBy = typeof DesignBy.Type;

/**
 * How far a saved design is on its way into the project's main. `main` is where main stands to it:
 * `new` never held it, `ahead` the design was drawn on since, `behind` main holds what the design
 * never was, `apart` both moved on, `none` the project has no main yet and the design waits for it.
 */
export const DesignPlace = Schema.Struct({
  main: Schema.Literals(["none", "new", "same", "ahead", "behind", "apart"]),
  /** The change HQ is taking into main for it now. */
  landing: Schema.optionalKey(PositiveInt),
  /**
   * The Draft it goes in with. `holds` false: the Draft of the conversation that draws it, handed
   * over before the design was in it. `newer`: drawn on since the Draft was handed over.
   */
  draft: Schema.optionalKey(
    Schema.Struct({
      number: PositiveInt,
      title: Schema.String,
      holds: Schema.Boolean,
      newer: Schema.Boolean,
    }),
  ),
});
export type DesignPlace = typeof DesignPlace.Type;

/**
 * Whether the project holds the design as it stands here. `saving` is a moment; `waiting` lasts:
 * the Mate is in no project yet, HQ does not answer, HQ refused it (`answer`, in HQ's word), or its
 * folder has a name git gives no branch.
 */
export const DesignSaved = Schema.Union([
  Schema.TaggedStruct("saved", {
    /** ISO time and hands of its last save; none for one the project held before Mates saved. */
    at: Schema.NullOr(Schema.String),
    by: Schema.Array(DesignBy),
    /** Absent until HQ's main and the Mate's Drafts have been read. */
    place: Schema.optionalKey(DesignPlace),
    /**
     * Files the folder holds that this Mate cannot read (no permission, a broken disk): the
     * project holds them as it did, and nothing of them is saved from here. Absent: none.
     */
    unread: Schema.optionalKey(Schema.Array(DesignFileName)),
  }),
  Schema.TaggedStruct("saving", {}),
  Schema.TaggedStruct("waiting", {
    why: Schema.Literals(["no-project", "no-answer", "refused", "name"]),
    answer: Schema.optionalKey(Schema.String),
  }),
]);
export type DesignSaved = typeof DesignSaved.Type;

export const DesignSummary = Schema.Struct({
  path: DesignPath,
  name: TrimmedNonEmptyString,
  screens: NonNegativeInt,
  /** ISO time its newest file changed; null where the disk did not say. */
  changedAt: Schema.NullOr(Schema.String),
  /** Where the project's own stands; absent for one the project does not hold. */
  saved: Schema.optionalKey(DesignSaved),
  /** Found outside the project, in a service's code or the Mate's own folder: it can move in. */
  movable: Schema.optionalKey(Schema.Literal(true)),
  /** It offers its components and variables to the project's other designs (its design.json). */
  isLibrary: Schema.optionalKey(Schema.Literal(true)),
  /** Its look is a style the project's new designs may start from (its design.json). */
  isStyle: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The conversations whose agent's call writes in it now, from the call's first letters to its
   * end, told at those two moments only and never kept. A design being made by one is listed
   * before its folder is there: no screens yet. Absent: none, or a Mate before.
   */
  writing: Schema.optionalKey(Schema.Array(TrimmedNonEmptyString)),
});
export type DesignSummary = typeof DesignSummary.Type;

/** The project's designs, and those found elsewhere in the Mate's workspace, sent whole at each change. */
export const DesignList = Schema.Struct({
  designs: Schema.Array(DesignSummary),
  /**
   * The folder a new design goes in, as its path begins: a design `checkout` in `app-designs` is
   * `app-designs/design/checkout`, in `""` it is `design/checkout`. Absent on a server from before
   * designs were the project's.
   */
  home: Schema.optionalKey(Schema.String),
  /** Where an agent in this container reads how to draw a design; only it can open the address. */
  guide: Schema.String,
  /** The Mate's own browser is there, to bring a page of the web into a design. Absent: it is not. */
  pages: Schema.optionalKey(Schema.Boolean),
  /**
   * Every design the project holds is in the list: false while the Mate, since its start, still
   * brings the project's designs in. Absent for a Mate in no project, or from before it said so.
   */
  whole: Schema.optionalKey(Schema.Boolean),
});
export type DesignList = typeof DesignList.Type;

/**
 * The design list as `subscribeDesignList` tells it: the whole list once, as the subscription
 * begins, then only what changed (`listChanges`): the summaries that differ, by path, the paths
 * gone, and the list's own fields that changed (`home`, `guide`, `pages`, `whole`; one absent
 * there is unchanged, `null` for one that went).
 */
export const DesignListEvent = Schema.Union([
  Schema.TaggedStruct("list", { list: DesignList }),
  Schema.TaggedStruct("changed", {
    designs: Schema.Array(DesignSummary),
    gone: Schema.Array(DesignPath),
    home: Schema.optionalKey(Schema.NullOr(Schema.String)),
    guide: Schema.optionalKey(Schema.String),
    pages: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
    whole: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  }),
]);
export type DesignListEvent = typeof DesignListEvent.Type;

/**
 * Who wrote contents through the server: a person's hand on this Mate's canvas, the project (another
 * Mate's, taken in), or the server itself, which places new screens.
 */
export const DesignHandOrigin = Schema.Literals(["person", "project", "server"]);
export type DesignHandOrigin = typeof DesignHandOrigin.Type;

/**
 * The steps a text folds, by their stamps, as a Mate's record keeps them beside the text: per seat
 * its clocks as ranges (`["id-Juno.k2", "1-14,16"]`), then, where there are any, the clocks of that
 * seat's steps on the file the Mate heard and let go (`["id-Mira.k7", "", "3-4"]`). Told to a canvas
 * as `DesignFile`'s `holds` and `letGo`, each a pair per seat (a canvas built on pairs reads past
 * `letGo`).
 */
export const DesignHolds = Schema.Array(
  Schema.Tuple([Schema.String, Schema.String, Schema.optionalKey(Schema.String)]),
);

/** A text file as it stood on disk; `revision` names exactly these contents. */
export const DesignFile = Schema.Struct({
  file: DesignFileName,
  revision: TrimmedNonEmptyString,
  text: Schema.String,
  /**
   * On a `changed` event alone, who wrote these contents; absent there: found on disk, so this
   * Mate's own agent.
   */
  by: Schema.optionalKey(DesignHandOrigin),
  /**
   * Whose hand it was: beside `by: "project"`, whose save or live steps it came in with; beside
   * `by: "person"`, the person at this Mate who wrote it (`mate`: this Mate's project id, where
   * it has a project), never this Mate's agent; beside a `conversation`, this Mate. Absent from an
   * older Mate.
   */
  who: Schema.optionalKey(Schema.Array(DesignBy)),
  /**
   * On a `changed` event alone, with no `by`: the conversation of this Mate whose agent wrote these
   * contents, taken from its copy of the design. Absent: no conversation's (a hand outside the
   * copies), or a Mate before.
   */
  conversation: Schema.optionalKey(TrimmedNonEmptyString),
  /** It came as an earlier state was brought back: the ISO time that state is of. */
  back: Schema.optionalKey(Schema.String),
  /** What this new screen was called here until another person's took its name. */
  was: Schema.optionalKey(DesignFileName),
  /**
   * A page's or component's elements' ids, in document order, as this Mate shows the file: what a
   * step's ops name them by. Always there on a file a Mate shows (`DesignShownFile`).
   */
  ids: Schema.optionalKey(Schema.Array(DesignId)),
  /**
   * The steps this text folds, by their stamps: per seat its clocks as ranges (`["id-Juno.k2",
   * "1-14,16"]`), the Mate's own `see` of the file (its waiting steps too, a seat's steps let go
   * left out), read under the same lock as `version`. A canvas folds over the text only the steps
   * it does not hold. Absent from an older Mate.
   */
  holds: Schema.optionalKey(Schema.Array(Schema.Tuple([Schema.String, Schema.String]))),
  /**
   * The steps on this file its Mate heard and let go, by their stamps as `holds` says them
   * (`["id-Mira.k7", "3-4"]`): a canvas drops them. Absent from an older Mate and where none are;
   * an older canvas reads past it.
   */
  letGo: Schema.optionalKey(Schema.Array(Schema.Tuple([Schema.String, Schema.String]))),
  /**
   * Which make a page or component is, as this Mate's record folds it: the step that made it, or
   * `before` where it stood before every step the record holds. The same while its page is written
   * over, renamed or brought back; another where it was taken away and made anew. Absent from an
   * older Mate; an older canvas reads past it.
   */
  made: Schema.optionalKey(
    Schema.Union([
      Schema.Struct({ seat: DesignId, clock: NonNegativeInt }),
      Schema.Literal("before"),
    ]),
  ),
});
export type DesignFile = typeof DesignFile.Type;
export type DesignMade = NonNullable<DesignFile["made"]>;

/**
 * A file as a Mate shows it in a snapshot, a change or a write's answer: with its ids, a page's and
 * a component's elements' in document order, none for any other file. A Mate tells a text and
 * names its elements in one act, so a canvas never holds a page it cannot name.
 */
export const DesignShownFile = Schema.Struct({
  ...DesignFile.fields,
  ids: Schema.Array(DesignId),
});
export type DesignShownFile = typeof DesignShownFile.Type;

/**
 * Where a thing stands among a line of words (a parent that holds loose words): how many of the
 * words' characters before it, blanks left out, stand between `after` (the parent's start where
 * null) and it, and whether a blank stood right before and right after it. Laid there again,
 * held to a word's edge; absent: the parent holds no loose words.
 */
const DesignAmong = Schema.Struct({
  chars: Schema.Number,
  spaceBefore: Schema.Boolean,
  spaceAfter: Schema.Boolean,
});
export type DesignAmong = typeof DesignAmong.Type;

/** Where a thing stands among its parent's children: after `after` (null: first). */
const DesignPlaceAt = {
  parent: DesignId,
  after: Schema.NullOr(DesignId),
  among: Schema.optionalKey(DesignAmong),
};

/** Words with elements among them, an inline element by its id. */
export type DesignWordRun =
  | string
  | { readonly break: true }
  | { readonly node: string; readonly runs: ReadonlyArray<DesignWordRun>; readonly kept?: true };
const DesignWordRun: Schema.Codec<DesignWordRun> = Schema.Union([
  Schema.String,
  Schema.Struct({ break: Schema.Literal(true) }),
  Schema.Struct({
    node: Schema.String,
    runs: Schema.Array(Schema.suspend((): Schema.Codec<DesignWordRun> => DesignWordRun)),
    kept: Schema.optionalKey(Schema.Literal(true)),
  }),
]);

const DesignHead = Schema.Struct({
  title: Schema.optionalKey(Schema.String),
  width: Schema.optionalKey(Schema.Number),
  height: Schema.optionalKey(Schema.NullOr(Schema.Number)),
});

/** One change of one thing of a design's file, by id (SAVES-OPS.md §2; `@t3tools/shared/design/ops`). */
export const DesignOp = Schema.Union([
  Schema.Struct({
    op: Schema.Literal("style"),
    id: DesignId,
    prop: Schema.String,
    /** The inspector's values: what the panel shows and an undo's notes name. */
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
    when: Schema.optionalKey(Schema.Struct({ prop: Schema.String, value: Schema.String })),
    /**
     * What the edit wrote on the element for this property, read off its own page before and
     * after it: class tokens with their variants (`md:left-[169px]`), or `style:<prop>` for an
     * inline declaration (its value is `to`). A fold writes exactly these, never a value worked
     * out again from a theme.
     */
    add: Schema.Array(Schema.String),
    /** The tokens it took away from that element, as the page held them. */
    drop: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    op: Schema.Literal("class"),
    id: DesignId,
    name: Schema.String,
    to: Schema.Boolean,
    from: Schema.Boolean,
  }),
  Schema.Struct({
    op: Schema.Literal("attr"),
    id: DesignId,
    name: Schema.String,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    op: Schema.Literal("text"),
    id: DesignId,
    to: Schema.String,
    from: Schema.String,
  }),
  Schema.Struct({
    op: Schema.Literal("runs"),
    id: DesignId,
    to: Schema.Array(DesignWordRun),
    from: Schema.Array(DesignWordRun),
  }),
  Schema.Struct({
    op: Schema.Literal("insert"),
    id: DesignId,
    html: Schema.String,
    ...DesignPlaceAt,
  }),
  Schema.Struct({
    op: Schema.Literals(["delete", "restore"]),
    id: DesignId,
    was: Schema.String,
    ids: Schema.Array(DesignId),
    ...DesignPlaceAt,
  }),
  Schema.Struct({
    op: Schema.Literal("move"),
    id: DesignId,
    from: Schema.Struct(DesignPlaceAt),
    ...DesignPlaceAt,
  }),
  Schema.Struct({ op: Schema.Literal("head"), to: DesignHead, from: DesignHead }),
  /**
   * One part of the page outside the body (SAVES-OPS.md §2): `html` (its start tag), `doctype`,
   * or an element or comment of the head (not its title or viewport, which `head` says), named by
   * what it is (`link:<rel>:<href>`, `meta:<name>`, `script:<src>`, else `style#0`); its text,
   * null where it is not there.
   */
  Schema.Struct({
    op: Schema.Literal("outer"),
    part: Schema.String,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
    /**
     * A part put in: the part right before it on its side of the root, null where it is first.
     * One inside the root (`in:…`: a style, script or comment among what the page draws): the id
     * of the element right before it in its `parent`, null where it is first there.
     */
    after: Schema.optionalKey(Schema.NullOr(Schema.String)),
    parent: Schema.optionalKey(Schema.String),
    /** One inside the root: where among its holder's words, as a place says it. */
    among: Schema.optionalKey(DesignAmong),
  }),
  Schema.Struct({
    op: Schema.Literal("token"),
    id: DesignId,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    op: Schema.Literal("entry"),
    id: DesignId,
    to: Schema.Unknown,
    from: Schema.Unknown,
  }),
  Schema.Struct({ op: Schema.Literal("make"), file: DesignFileName, text: Schema.String }),
  Schema.Struct({
    op: Schema.Literal("drop"),
    file: DesignFileName,
    was: Schema.String,
    /** Its elements' ids in document order: an undone drop brings the page back with them. */
    ids: Schema.optionalKey(Schema.Array(DesignId)),
  }),
  Schema.Struct({
    op: Schema.Literal("undo"),
    of: Schema.Struct({ seat: DesignId, clock: NonNegativeInt }),
    /** The places of the named step's ops it does not take back. */
    keep: Schema.optionalKey(Schema.Array(NonNegativeInt)),
  }),
  Schema.Struct({
    op: Schema.Literal("whole"),
    file: DesignFileName,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
  }),
]);
export type DesignOp = typeof DesignOp.Type;

/**
 * A step's place in the order of every Mate (SAVES-OPS.md §1, §3): its seat and its counter. A
 * canvas's seat is its Mate's (`DesignSnapshot.seat`), a dot and the tab's own mark.
 */
export const DesignStamp = Schema.Struct({ seat: DesignId, clock: NonNegativeInt });
export type DesignStamp = typeof DesignStamp.Type;

/**
 * An agent's write of a page its conversation never read: `over`, the persons whose things on it
 * the write took or set otherwise, as its Mate knew them (its steps and the design's saves), but
 * whoever asked its turn. Each is told the page was written anew. An older Mate reads past it.
 */
export const DesignUnread = Schema.Struct({ over: Schema.Array(DesignBy) });
export type DesignUnread = typeof DesignUnread.Type;

/** One step of a person's on one file: its ops, in the order they were made. */
export const DesignOpStep = Schema.Struct({
  seat: DesignId,
  clock: NonNegativeInt,
  ops: Schema.Array(DesignOp),
  /** On an agent's write that says the page anew: what the page it was written on held. */
  saw: Schema.optionalKey(DesignHolds),
  unread: Schema.optionalKey(DesignUnread),
  /**
   * On an agent's write that takes or sets another agent's thing: what the page it was written on
   * held, by seat. For telling only: the agent whose step it lacks is told its thing went (it
   * changes nothing of what stands). An older Mate reads past it.
   */
  heard: Schema.optionalKey(DesignHolds),
});
export type DesignOpStep = typeof DesignOpStep.Type;

/** A picture or font: its address is signed by the server and opens in a sandboxed frame. */
export const DesignAsset = Schema.Struct({
  file: DesignFileName,
  revision: TrimmedNonEmptyString,
  url: TrimmedNonEmptyString,
});
export type DesignAsset = typeof DesignAsset.Type;

/**
 * One thing two people changed at once, each their own way: what the project held already stands,
 * and the other stays in the design's history. Everything else both changed is there.
 */
export const DesignClash = Schema.Struct({
  /** The file it is in; for a screen's place, the screen. */
  file: DesignFileName,
  of: Schema.Literals([
    "words",
    "look",
    "place",
    "settings",
    "note",
    "variable",
    /** The whole file: the two could not be read as one. */
    "all",
  ]),
  /** What it is called: an element's name, a variable's; empty where the file says it. */
  label: Schema.String,
  /** The element's tag, for one of a page. */
  tag: Schema.optionalKey(Schema.String),
  /**
   * The element's id in its file, where it is one (the ids a file's steps name it by): what a
   * canvas knows its own work by. An older Mate sends none.
   */
  id: Schema.optionalKey(DesignId),
  /**
   * What happened, to the one in `lost` (SAVES-OPS.md, "What a person is told"): `both` both
   * changed it and `who`'s stands; `kept` they deleted it and `who` changed it, so it stands;
   * `gone` `who` deleted it and their change went with it; `undone` `who`, its maker, took it back
   * and their change went with it; `since` their undo was not taken back, `who` changed it since
   * (empty: a hand not known here, or a step older than all the Mate holds); `unplaced` it could
   * not be put in place, nobody's doing (`who` empty).
   */
  kind: Schema.Literals(["both", "kept", "gone", "undone", "since", "unplaced"]),
  /**
   * `both` or `gone`: `who` changed or deleted it after the one in `lost`, whose step on it was
   * the last before theirs, saved or not; absent, the two were at once. An older canvas reads past it.
   */
  after: Schema.optionalKey(Schema.Literal(true)),
  /**
   * `since`: the thing is not there now, `who` deleted it; absent, it stands and `who` changed it.
   * An older canvas reads past it.
   */
  gone: Schema.optionalKey(Schema.Literal(true)),
  /**
   * `unplaced`: what it was on was made by another Mate's step that Mate never saved, let go here
   * after that Mate stopped; `who` made it, where known. An older canvas reads past it.
   */
  unsaved: Schema.optionalKey(Schema.Literal(true)),
  /**
   * `gone`: `who` (a Mate's agent) wrote the page anew without having read it, taking what was hers;
   * her page as it stood is in its history. An older canvas reads past it.
   */
  anew: Schema.optionalKey(Schema.Literal(true)),
  /** Whose stands, and whose does not. */
  who: Schema.Array(DesignBy),
  lost: Schema.Array(DesignBy),
  /**
   * The step that took it, where one did: a canvas tells one write once, whoever knows it first.
   * An older Mate sends none; an older canvas reads past it.
   */
  step: Schema.optionalKey(DesignStamp),
});
export type DesignClash = typeof DesignClash.Type;

/** A file clashes are in: as it stands, and as it would with the word of the one overruled. */
export const DesignAside = Schema.Struct({
  file: DesignFileName,
  theirs: Schema.String,
  mine: Schema.String,
});
export type DesignAside = typeof DesignAside.Type;

/**
 * Where a Mate stands in the order of steps: its seat, the prefix of every seat of a canvas of it,
 * and the highest counter of a step it has seen of the design, any seat's, so a canvas stamps its
 * next one past it. A Mate says it in every snapshot and change: it sends none before its first
 * settle of the design, so a canvas never draws on a design without it.
 */
/**
 * Which state of the design, as this Mate shows it, the files were read from: raised with every state
 * it publishes or answers with, per design and server run (SAVES-OPS.md §6b, "Order of what a
 * canvas is shown"). A file or a removal from an older version never replaces one from a newer;
 * a snapshot starts anew.
 */
const DesignVersion = NonNegativeInt;

const DesignOrder = {
  version: DesignVersion,
  seat: DesignId,
  clock: NonNegativeInt,
  /**
   * The design stands in a copy (a mounted service's repository, a lease, the server's own folder
   * in development): it is only looked at, takes no steps and has no saves; `clock` then means
   * nothing. Absent for every design a person draws on.
   */
  look: Schema.optionalKey(Schema.Literal(true)),
};

export const DesignSnapshot = Schema.TaggedStruct("snapshot", {
  path: DesignPath,
  files: Schema.Array(DesignShownFile),
  assets: Schema.Array(DesignAsset),
  /** Files left out for their size. */
  skipped: Schema.Array(DesignFileName),
  ...DesignOrder,
});
export type DesignSnapshot = typeof DesignSnapshot.Type;

/** A commit's name, as the history names a state of the design. */
const DesignStateId = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/u));

/**
 * Whose hand took a file away, as a change says it: as `by` and `who` say it of a file it writes;
 * absent `by`: this Mate's own agent, `who` naming this Mate where a conversation's copy took it.
 */
export const DesignRemoval = Schema.Struct({
  file: DesignFileName,
  by: Schema.optionalKey(DesignHandOrigin),
  who: Schema.optionalKey(Schema.Array(DesignBy)),
});
export type DesignRemoval = typeof DesignRemoval.Type;

/** First the whole design, then only what changed. */
export const DesignEvent = Schema.Union([
  DesignSnapshot,
  Schema.TaggedStruct("changed", {
    files: Schema.Array(DesignShownFile),
    assets: Schema.Array(DesignAsset),
    removed: Schema.Array(DesignFileName),
    /** Beside `removed`, the hand of each removal the Mate knows of. Absent from an older Mate. */
    removedBy: Schema.optionalKey(Schema.Array(DesignRemoval)),
    /** What this change could keep of one person only: told once, as it happens. */
    clashes: Schema.optionalKey(Schema.Array(DesignClash)),
    /** Beside `clashes`, to bring back what did not stand. Absent from an older Mate. */
    asides: Schema.optionalKey(Schema.Array(DesignAside)),
    ...DesignOrder,
  }),
  /** The folder is gone: deleted here or by another Mate, or moved. */
  Schema.TaggedStruct("gone", {
    version: DesignVersion,
    /** Who deleted it, where a hand is known. */
    by: Schema.optionalKey(Schema.Array(DesignBy)),
    /**
     * The state that brings the project's design back whole, with what was drawn in it here as it
     * was deleted (`designs.bringBack`). Absent: it was never saved, or a Mate before.
     */
    back: Schema.optionalKey(DesignStateId),
  }),
]);
export type DesignEvent = typeof DesignEvent.Type;

/**
 * A page or the theme an agent's call is writing in the design now, before it is on disk: a
 * picture of the work under way for whoever has the design open, never a file, a step or a save.
 * The call's text of the file so far grows by `text` at `at` (0: whole anew); `whole`: the call's
 * input has closed it. `text` null: the call ended, its file to come, or not where `failed`. `place`:
 * for a page the design does not hold yet, the row its Mate would give it now (`rowArrivals`), told
 * with its first text.
 */
export const DesignWriting = Schema.Struct({
  call: TrimmedNonEmptyString,
  file: DesignFileName,
  at: NonNegativeInt,
  text: Schema.NullOr(Schema.String),
  whole: Schema.optionalKey(Schema.Literal(true)),
  failed: Schema.optionalKey(Schema.Literal(true)),
  place: Schema.optionalKey(Schema.Struct({ at: Schema.Number, n: NonNegativeInt })),
});
export type DesignWriting = typeof DesignWriting.Type;

export const DesignSubscribeInput = Schema.Struct({ path: DesignPath });
export type DesignSubscribeInput = typeof DesignSubscribeInput.Type;

/**
 * One file's new contents. `base` is the revision they were made from, null for a file that must
 * not exist yet; `text` null deletes it. `steps`: the person's steps on it, in their order, some
 * maybe sent before: a Mate that reads them takes each (seat, clock) once, puts it on the file as
 * it holds it and leaves `base` and `text` aside. A canvas always sends steps; texts alone are the
 * design list's own acts (a design duplicated, renamed or deleted).
 */
export const DesignFileEdit = Schema.Struct({
  file: DesignFileName,
  base: Schema.NullOr(TrimmedNonEmptyString),
  text: Schema.NullOr(Schema.String),
  steps: Schema.optionalKey(Schema.Array(DesignOpStep)),
  /**
   * The Mate's state (`DesignSnapshot.version`) the canvas had taken the file in when it sent its
   * steps: a page whose name went to another's page in a later state is the page they were drawn
   * on, where it went. Absent (an older web): the steps go by the file's name.
   */
  told: Schema.optionalKey(DesignVersion),
});
export type DesignFileEdit = typeof DesignFileEdit.Type;

/** All edits are written, or none: one stale base refuses the whole write. */
export const DesignWriteInput = Schema.Struct({
  path: DesignPath,
  edits: Schema.Array(DesignFileEdit),
  writer: Schema.optionalKey(DesignWriterName),
  /** The conversation whose canvas wrote it: its open Draft takes the design along. */
  thread: Schema.optionalKey(ThreadId),
});
export type DesignWriteInput = typeof DesignWriteInput.Type;

export const DesignWriteResult = Schema.Union([
  Schema.TaggedStruct("written", {
    version: DesignVersion,
    /**
     * The files as they stand after the write. Absent where the Mate answers once the steps are
     * kept, before it folds them: the pages then come as `changed`, saying which steps they hold.
     */
    files: Schema.optionalKey(Schema.Array(DesignShownFile)),
    /**
     * Every step of the write the Mate holds now, kept on its disk before it answered, also one
     * it had already; a step whose seat is not its own is left out. Empty for a write of texts
     * alone (the design list's own acts).
     */
    took: Schema.Array(DesignStamp),
  }),
  /** Somebody wrote first: the files as they stand now, to make the edit again on. */
  Schema.TaggedStruct("conflict", {
    version: DesignVersion,
    files: Schema.Array(DesignShownFile),
    removed: Schema.Array(DesignFileName),
  }),
]);
export type DesignWriteResult = typeof DesignWriteResult.Type;

export const DesignPutAssetInput = Schema.Struct({
  path: DesignPath,
  /** The name it came with; the server makes it a safe, free one under `assets/`. */
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  base64: Schema.String,
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignPutAssetInput = typeof DesignPutAssetInput.Type;

/**
 * A file of a photo's folder put in by its editor's Done, under the exact name it gives:
 * `assets/<name>.photo/t-<digest>.png`, a tile named by what it holds, or
 * `assets/<name>.photo/<name>-<n>.webp`, the flat picture of the state Done writes.
 */
export const DesignPutPhotoFileInput = Schema.Struct({
  path: DesignPath,
  file: DesignFileName,
  base64: Schema.String,
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignPutPhotoFileInput = typeof DesignPutPhotoFileInput.Type;

/** A photo's file as it stands in the design: written now, or a tile that was there already. */
export const DesignPhotoFilePut = Schema.Struct({ file: DesignFileName });
export type DesignPhotoFilePut = typeof DesignPhotoFilePut.Type;

/**
 * What a font file says of itself: the family it belongs to, its weight (`400`, or a variable
 * font's range, `100 900`) and whether it is an italic.
 */
export const DesignFontNamed = Schema.Struct({
  family: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  weight: TrimmedNonEmptyString.check(Schema.isMaxLength(16)),
  style: Schema.Literals(["normal", "italic"]),
});
export type DesignFontNamed = typeof DesignFontNamed.Type;

/**
 * A picture or font put in a design: its file's name there. `font` is what a font's own tables
 * say, read by the Mate as it takes the file in; absent for a picture, for a font that says
 * nothing of itself, and from a Mate that does not read fonts yet. Without it a font is called by
 * its file's name.
 */
export const DesignAssetPut = Schema.Struct({
  file: Schema.String,
  font: Schema.optionalKey(DesignFontNamed),
});
export type DesignAssetPut = typeof DesignAssetPut.Type;

/**
 * An open font: a family anybody may use, which a person takes into a design by its name without
 * having its file. The Mate finds it and fetches it; the page asks nothing of anybody else.
 */
export const DesignOpenFont = Schema.Struct({
  /** Its name among the open fonts, as the Mate found it: `cormorant-garamond`. */
  id: TrimmedNonEmptyString.check(Schema.isMaxLength(120)),
  family: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  /** Its kind as its source names it: `serif`, `sans-serif`, `display`, `handwriting`, `monospace`. */
  category: Schema.String,
  weights: Schema.Array(PositiveInt),
  italic: Schema.Boolean,
  /**
   * Its name's own letters in its own face, as a font file's `data:` address, for a list to draw
   * the name in: absent where its source gave none in time.
   */
  sample: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(60_000))),
});
export type DesignOpenFont = typeof DesignOpenFont.Type;

/** What a person typed of a font's name. */
export const DesignFindFontsInput = Schema.Struct({
  query: TrimmedNonEmptyString.check(Schema.isMaxLength(80)),
});
export type DesignFindFontsInput = typeof DesignFindFontsInput.Type;

/** The open fonts whose name begins with, or holds, what was typed: eight at the most. */
export const DesignFontsFound = Schema.Struct({ fonts: Schema.Array(DesignOpenFont) });
export type DesignFontsFound = typeof DesignFontsFound.Type;

/** An open font taken into a design: `id` as a search answered it. */
export const DesignTakeFontInput = Schema.Struct({
  path: DesignPath,
  id: TrimmedNonEmptyString.check(Schema.isMaxLength(120)),
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignTakeFontInput = typeof DesignTakeFontInput.Type;

/**
 * The family as it now stands in the design: its files under `assets/`, each with what it says
 * of itself, for the faces the page writes into the theme. Its licence's text stands beside them.
 */
export const DesignFontTaken = Schema.Struct({
  family: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  files: Schema.Array(Schema.Struct({ file: DesignFileName, font: DesignFontNamed })),
});
export type DesignFontTaken = typeof DesignFontTaken.Type;

/**
 * Files of one design copied into another of this Mate's: a library's component taken in with the
 * pictures it names. A name the other design holds already gets the next free one, and the copied
 * text files name it so.
 */
export const DesignCopyInput = Schema.Struct({
  from: DesignPath,
  into: DesignPath,
  files: Schema.Array(DesignFileName).check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignCopyInput = typeof DesignCopyInput.Type;

/** Where each file landed in the design it was copied into. */
export const DesignCopied = Schema.Struct({
  files: Schema.Array(Schema.Struct({ from: DesignFileName, file: DesignFileName })),
});
export type DesignCopied = typeof DesignCopied.Type;

/**
 * A page of the web brought into a design as a screen, read by the Mate's own browser at `width`:
 * the whole page, or the one element `selector` names; in the dark colour scheme with `dark`, as
 * the page stood on the canvas. A Mate that knows no `dark` reads it light.
 */
export const DesignBringPageInput = Schema.Struct({
  path: DesignPath,
  url: TrimmedNonEmptyString.check(Schema.isMaxLength(2048)),
  width: PositiveInt.check(Schema.isLessThanOrEqualTo(3840)),
  selector: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(512))),
  dark: Schema.optionalKey(Schema.Literal(true)),
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignBringPageInput = typeof DesignBringPageInput.Type;

/** How a page's bringing ended: its new screen, or why not, said for the person. */
export const DesignBrought = Schema.Union([
  Schema.TaggedStruct("brought", {
    file: DesignFileName,
    /** Pictures the page showed that could not be copied: they show from their own address. */
    picturesLeft: NonNegativeInt,
    /** The page's font families whose files could not come: their words show in the next face. */
    facesLeft: Schema.Array(Schema.String),
    /** The page was larger than a screen takes: its end was left out. */
    cut: Schema.Boolean,
  }),
  Schema.TaggedStruct("refused", {
    reason: Schema.Literals(["no_browser", "address", "busy", "unreadable", "timed_out"]),
    message: Schema.String,
  }),
]);
export type DesignBrought = typeof DesignBrought.Type;

/**
 * A picture of a page of the web taken by the Mate's own browser at `width`, the whole page, put in
 * the design's `assets/` under `name`: its visible elements' boxes travel inside the picture
 * (`elementBoxes.ts`, a PNG text chunk), so pointing at it finds them wherever the picture goes.
 */
export const DesignTakePictureInput = Schema.Struct({
  path: DesignPath,
  url: TrimmedNonEmptyString.check(Schema.isMaxLength(2048)),
  width: PositiveInt.check(Schema.isLessThanOrEqualTo(3840)),
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(120)),
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignTakePictureInput = typeof DesignTakePictureInput.Type;

/**
 * A page of the web as the Mate's own browser opens it at `width`, read and written nowhere: where
 * it ended (an app sends a browser that is not signed in to its sign-in), its visible elements'
 * boxes (`elementBoxes.ts`) and its whole height; with `whole`, a picture of the whole page too.
 * Its browser is signed in to nothing. A Mate that offers it says so (`capabilities.pageRead`).
 */
export const DesignReadPageInput = Schema.Struct({
  url: TrimmedNonEmptyString.check(Schema.isMaxLength(2048)),
  width: PositiveInt.check(Schema.isLessThanOrEqualTo(3840)),
  whole: Schema.optionalKey(Schema.Literal(true)),
});
export type DesignReadPageInput = typeof DesignReadPageInput.Type;

/** One visible element of a page where it stands on the whole page, in CSS pixels. */
export const DesignPageElement = Schema.Struct({
  selector: Schema.String,
  tag: Schema.String,
  words: Schema.String,
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
  /** The few computed values a person names it by, one `name=value` a line (`elementBoxes.ts`). */
  look: Schema.optionalKey(Schema.String),
});
export type DesignPageElement = typeof DesignPageElement.Type;

/** How a page's reading ended: what the Mate's browser found there, or why not, said for the person. */
export const DesignPageRead = Schema.Union([
  Schema.TaggedStruct("read", {
    /** The address the browser ended at, after every redirect the page made. */
    at: Schema.String,
    height: PositiveInt,
    elements: Schema.Array(DesignPageElement),
    /** The whole page, a JPEG in base64, at the asked width; only where `whole` was asked. */
    picture: Schema.optionalKey(Schema.String),
  }),
  Schema.TaggedStruct("refused", {
    reason: Schema.Literals(["no_browser", "address", "busy", "unreadable", "timed_out"]),
    message: Schema.String,
  }),
]);
export type DesignPageRead = typeof DesignPageRead.Type;

/** How a picture's taking ended: its file in the design's assets, or why not, said for the person. */
export const DesignPictured = Schema.Union([
  Schema.TaggedStruct("taken", {
    file: DesignFileName,
    width: PositiveInt,
    height: PositiveInt,
  }),
  Schema.TaggedStruct("refused", {
    reason: Schema.Literals(["no_browser", "address", "busy", "unreadable", "timed_out"]),
    message: Schema.String,
  }),
]);
export type DesignPictured = typeof DesignPictured.Type;

/**
 * One of a design's pictures traced to SVG, to stand in a screen as a drawing: `flat` keeps its
 * colours as flat shapes (a logo, an illustration), `bw` one colour on none (a mark, a line drawing).
 */
export const DesignVectoriseInput = Schema.Struct({
  path: DesignPath,
  file: DesignFileName,
  look: Schema.Literals(["flat", "bw"]),
});
export type DesignVectoriseInput = typeof DesignVectoriseInput.Type;

/** A design found outside the project, to be the project's from now on. */
export const DesignMoveInput = Schema.Struct({
  path: DesignPath,
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignMoveInput = typeof DesignMoveInput.Type;

/** One of the project's designs, for a press that takes it further: into main, or into its Draft. */
export const DesignCarryInput = Schema.Struct({ path: DesignPath });
export type DesignCarryInput = typeof DesignCarryInput.Type;

/**
 * One sitting of a design's history: its saves close together in time, by hands that met in it. It
 * is named by its last save, whose state is the design as the sitting left it.
 */
export const DesignSitting = Schema.Struct({
  id: DesignStateId,
  /** ISO time of its last save, and of its first. */
  at: Schema.String,
  from: Schema.String,
  by: Schema.Array(DesignBy),
  /**
   * What differs between the design before it and as it left it, by file name, the latest first: a
   * screen that came and went within it is not here.
   */
  files: Schema.Array(DesignFileName),
  /** What the screens among them were called then, by file. Absent from an older Mate. */
  names: Schema.optionalKey(Schema.Record(DesignFileName, Schema.String)),
  /**
   * What stands different after it, in a person's few words (`changeWords`). Absent: the sitting
   * the design began in, one that changed nothing a person would name, or an older Mate.
   */
  what: Schema.optionalKey(Schema.String),
  /** It brought an earlier state back and drew nothing else: the ISO time that state is of. */
  back: Schema.optionalKey(Schema.String),
  /** Work that did not stand: somebody else's of the same thing did. */
  beside: Schema.optionalKey(Schema.Literal(true)),
});
export type DesignSitting = typeof DesignSitting.Type;

/** Newest first; the first is the design as it was last saved. */
export const DesignHistory = Schema.Struct({
  sittings: Schema.Array(DesignSitting),
  /** The last save that touched each file, as far back as the history is read. */
  last: Schema.Array(
    Schema.Struct({ file: DesignFileName, at: Schema.String, by: Schema.Array(DesignBy) }),
  ),
});
export type DesignHistory = typeof DesignHistory.Type;

/** One earlier state of a design. */
export const DesignPastInput = Schema.Struct({ path: DesignPath, id: DesignStateId });
export type DesignPastInput = typeof DesignPastInput.Type;

/**
 * The design as it was: its text files, and those of its pictures and fonts still in its folder,
 * which are the ones it has today under their names.
 */
export const DesignPast = Schema.Struct({
  files: Schema.Array(DesignFile),
  assets: Schema.Array(DesignAsset),
});
export type DesignPast = typeof DesignPast.Type;

/** Makes the design again what it was, as a change of the person's: what stood before stays in its history. */
export const DesignBringBackInput = Schema.Struct({
  ...DesignPastInput.fields,
  writer: Schema.optionalKey(DesignWriterName),
  thread: Schema.optionalKey(ThreadId),
});
export type DesignBringBackInput = typeof DesignBringBackInput.Type;

/** What a press did: in main now, on its way there, or in a Draft, by its number. */
export const DesignCarried = Schema.Union([
  Schema.TaggedStruct("in-main", {}),
  Schema.TaggedStruct("landing", { number: PositiveInt }),
  Schema.TaggedStruct("in-draft", { number: PositiveInt }),
  /** What main holds newer is in the design now, with what was drawn here. */
  Schema.TaggedStruct("brought-in", {}),
]);
export type DesignCarried = typeof DesignCarried.Type;

export const DesignFailure = Schema.Literals([
  "not_found",
  "outside_workspace",
  "not_a_design_file",
  "too_large",
  "unreadable",
  "unwritable",
  /** The project did not take it: the design is still where it was. */
  "not_saved",
  /** It cannot go there now; the message says why. */
  "not_now",
  /** It may have gone through: the answer was lost, and nothing is sent again on its own. */
  "unconfirmed",
]);
export type DesignFailure = typeof DesignFailure.Type;

export class DesignError extends Schema.TaggedError<DesignError>()("DesignError", {
  failure: DesignFailure,
  message: TrimmedNonEmptyString,
}) {}

// ── pictures and videos made on a key ─────────────────────────────────────────────────────────

/** What HQ makes on a media key (`zeropsio/mate-hq:spec/media.md`, Makes). */
export const MadeKind = Schema.Literals(["picture", "video"]);
export type MadeKind = typeof MadeKind.Type;

/** A picture's acts, and a video's one: its first frame, if any, the picture it starts from. */
export const MadeAct = Schema.Literals(["new", "another", "change", "wider", "cutout", "video"]);
export type MadeAct = typeof MadeAct.Type;

export const MediaProvider = Schema.Literals(["openai", "openrouter"]);
export type MediaProvider = typeof MediaProvider.Type;

/** A model of HQ's table for the payer's provider; a picture's price `aboutUsd`, a video's per second. */
export const MadeModel = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: MadeKind,
  acts: Schema.Array(Schema.String),
  ratios: Schema.Array(Schema.String),
  seconds: Schema.optionalKey(Schema.Array(Schema.Number)),
  aboutUsd: Schema.optionalKey(Schema.Number),
  perSecondUsd: Schema.optionalKey(Schema.Number),
});
export type MadeModel = typeof MadeModel.Type;

/**
 * HQ's offer of one kind to one person, as the Mate passes it on untouched (`designs.madeOffer`):
 * which key would pay (`own`, `organisation`, or none and why), what is wrong with it, what is left
 * this month and the models. `by` names the key's giver by Zerops user id beside `not-on`.
 */
export const MadeOffer = Schema.Struct({
  payer: Schema.NullOr(Schema.Literals(["own", "organisation"])),
  provider: Schema.optionalKey(MediaProvider),
  reason: Schema.optionalKey(Schema.String),
  by: Schema.optionalKey(Schema.String),
  trouble: Schema.optionalKey(
    Schema.Struct({ reason: Schema.String, limit: Schema.optionalKey(Schema.String) }),
  ),
  leftUsd: Schema.optionalKey(Schema.Number),
  models: Schema.Array(MadeModel),
});
export type MadeOffer = typeof MadeOffer.Type;

export const DesignMadeOfferInput = Schema.Struct({ kind: MadeKind });
export type DesignMadeOfferInput = typeof DesignMadeOfferInput.Type;

/**
 * How a box takes a wider picture made into it, said at the press, where its place is measured:
 * the picture's `ratio`, which the box takes with it (its height follows its width), and its new
 * `width` in pixels where it grows; without one it keeps its width and gives up height.
 */
export const MadeFit = Schema.Struct({
  ratio: TrimmedNonEmptyString.check(Schema.isMaxLength(16)),
  width: Schema.optionalKey(PositiveInt),
});
export type MadeFit = typeof MadeFit.Type;

/**
 * A press of the Picture menu: make `kind` into the box `element` (its lasting id) of `screen`,
 * the Mate asking HQ with the presser as who asked. `from`: the design's picture it starts from.
 * A video carries the `price` its card showed; HQ refuses another.
 */
export const DesignMakeInput = Schema.Struct({
  path: DesignPath,
  screen: DesignFileName,
  element: DesignId,
  kind: MadeKind,
  act: MadeAct,
  model: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  words: Schema.String.check(Schema.isMaxLength(4000)),
  ratio: TrimmedNonEmptyString.check(Schema.isMaxLength(16)),
  seconds: Schema.optionalKey(PositiveInt),
  price: Schema.optionalKey(Schema.Number),
  from: Schema.optionalKey(DesignFileName),
  /** A wider picture's: how its box takes it. */
  fit: Schema.optionalKey(MadeFit),
  writer: Schema.optionalKey(DesignWriterName),
});
export type DesignMakeInput = typeof DesignMakeInput.Type;

/** HQ took the make: its id and the price it holds it to. */
export const DesignMakeAccepted = Schema.Struct({
  id: TrimmedNonEmptyString,
  price: Schema.Number,
});
export type DesignMakeAccepted = typeof DesignMakeAccepted.Type;

/**
 * A picture or video the Mate makes into a box: from HQ taking it until the file stands in the box,
 * or, failed, until somebody reads why (`designs.madeRead`). `file`: it is made and stands in the
 * design, for the asker's canvas to put in its box as their own change (`designs.madePlaced`);
 * the Mate puts it in itself where no canvas of theirs does. Every canvas on the design is told
 * the same list (`subscribeDesignMaking`).
 */
export const DesignMaking = Schema.Struct({
  id: TrimmedNonEmptyString,
  screen: DesignFileName,
  element: DesignId,
  kind: MadeKind,
  by: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("person"), id: Schema.String, name: Schema.String }),
    Schema.Struct({
      kind: Schema.Literal("mate"),
      name: Schema.String,
      face: Schema.optionalKey(Schema.String),
    }),
  ]),
  /** When HQ took it, ms since the epoch. */
  since: NonNegativeInt,
  file: Schema.optionalKey(DesignFileName),
  failed: Schema.optionalKey(Schema.String),
  /** A wider picture's: how its box takes it, with the file, as one change. */
  fit: Schema.optionalKey(MadeFit),
});
export type DesignMaking = typeof DesignMaking.Type;

/** One of a design's makes, by its id: read (a failure), or put in its box by the asker's canvas. */
export const DesignMadeInput = Schema.Struct({ path: DesignPath, id: TrimmedNonEmptyString });
export type DesignMadeInput = typeof DesignMadeInput.Type;
