/**
 * What stands beside the conversation once the voice is asked to show it: a page of the side panel,
 * one version in its browser, or the review that holds a change's or a release's own buttons. It
 * only decides; the page opens it by its own presses, and what a review signs its person presses.
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import {
  addressRoute,
  browserDestination,
  firstAddress,
  framedPlace,
} from "@t3tools/client-runtime/zerops/addressFirst";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import type { ChangeCardModel } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { MergedGateState } from "@t3tools/client-runtime/zerops/work/mergedGate";
import {
  changeEnding,
  previewCheckRuns,
  previewFailureKept,
} from "@t3tools/client-runtime/zerops/work/workStep";

import { listWords } from "@t3tools/shared/listWords";

import { browserView, DRAFT_AWAY_WORDS } from "~/components/zerops/mateBrowser/mateBrowser.logic";
import { pageAskedBy, type RightPanelLauncherKind } from "~/rightPanelKinds";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";

import type { ShowAnswer, ShownOther } from "~/zerops/voice/call/callEngine";

const PLACES = { merged: "main", stage: "stage", production: "production" } as const;
const OTHERS_MOST = 4;

/** A page of the side panel as its own list offers it. */
export interface PanelPage {
  readonly kind: RightPanelLauncherKind;
  readonly label: string;
  readonly available: boolean;
  readonly unavailableHint: string;
}

/** A change as this needs it: whose it is, its title, and what its state is read from. */
export type ShowChange = Parameters<typeof changeEnding>[0] &
  Parameters<typeof previewCheckRuns>[0] & {
    readonly number: number;
    readonly branch?: string;
    readonly title: string;
    readonly mateProjectId: string;
    readonly updatedAt: string;
  };

export interface ShowNow {
  readonly pages: ReadonlyArray<PanelPage>;
  /** The addresses its browser lists. */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
  /** The changes this conversation makes now, whether their Drafts run or sleep. */
  readonly making: ReadonlyArray<number>;
  /** A run of this conversation goes on. */
  readonly working: boolean;
  /** The application's changes; `undefined` while unread. */
  readonly changes: ReadonlyArray<ShowChange> | undefined;
  /** The change this conversation worked on last, whichever conversation holds it. */
  readonly worked: number | undefined;
  /** Where a browser on that change goes (`copyFollowOf`); `undefined` while unread. */
  readonly follow: (number: number) => CopyFollow | undefined;
  /** Where this Mate's merged app opens: the part no other part calls. */
  readonly mergedDoor: () => string | undefined;
  /** Another Mate of the application, by its project. */
  readonly mateName: (projectId: string) => string | undefined;
  /** A change's card as it stands for this person; `undefined` while unread. */
  readonly card: (number: number) => Pick<ChangeCardModel, "press" | "status" | "stop"> | undefined;
  /** How what is merged gets to Production, and whether this person may take it there. */
  readonly gate: () => MergedGateState;
  /** The review open over the page, by its key. */
  readonly review: string | null;
  /** The panel, or a design in it, takes the conversation's place: a narrow window. */
  readonly covers: { readonly panel: boolean; readonly design: boolean };
}

export type ShowOpens =
  | { readonly kind: "page"; readonly page: RightPanelLauncherKind }
  | { readonly kind: "site"; readonly url: string }
  /** The browser on a change, which finds by itself where that runs; `wakes`: its sleeping address. */
  | { readonly kind: "change"; readonly number: number; readonly wakes?: string }
  /** The change's own review, or the next release's. */
  | { readonly kind: "review"; readonly number: number }
  | { readonly kind: "release" }
  | { readonly kind: "close-review" }
  | { readonly kind: "close" };

export interface ShowPlan {
  readonly opens: ShowOpens | null;
  readonly answer: ShowAnswer;
}

const refused = (why: string, others: ReadonlyArray<ShownOther> = []): ShowPlan => ({
  opens: null,
  answer: { shown: false, why, ...(others.length === 0 ? {} : { others }) },
});

const COVERS = "it covers the conversation, and closing it brings the conversation back";
/** Said without the address: a voice reads none, and it names a host. */
export const NOTHING_THERE = "nothing runs there now";
const WAKING = "it slept and is asked to wake, and opens there once it runs";
export const WHERE = {
  draft: "its Draft",
  dev: "its Draft",
  crew: "its Draft",
  preview: "its Preview",
  main: "its app",
  stage: "Stage",
  production: "Production",
} as const satisfies Record<AppAddress["kind"], string>;

const shownAs = (
  now: ShowNow,
  opens: ShowOpens,
  name: string,
  notes: ReadonlyArray<string | false | undefined>,
  others: ReadonlyArray<ShownOther> = [],
): ShowPlan => {
  const covers =
    (opens.kind === "page" || opens.kind === "site" || opens.kind === "change") &&
    (now.covers.panel || (opens.kind === "page" && opens.page === "design" && now.covers.design));
  const note = [covers && COVERS, ...notes].filter(Boolean);
  return {
    opens,
    answer: {
      shown: true,
      now: name,
      ...(note.length === 0 ? {} : { note: note.join("; ") }),
      ...(others.length === 0 ? {} : { others }),
    },
  };
};

/** Every press of that page is theirs, and what it allows is said yes to at the computer itself. */
const COMPUTERS_THERE =
  "looking at apps works there at any time, and where your clicks wait because they use the computer, Let it click now on it lets you go on; only when they ask how to connect one: they choose there what you may do and the computer's system, copy the line, paste it into that computer's terminal, then do what the page and that computer ask, and it shows up there by itself; what you may do on one, stopping you and letting you go on are theirs to press there too";

const siteNotes = (address: AppAddress) => [
  address.sleep !== undefined && WAKING,
  address.building === true &&
    "a newer version is being built, and the one before stands there until then",
  !framedPlace(address.place) && "it opens only in its own tab, and its link stands there",
];

/** Lower case and without accents, as a heard name is held against a title. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();

interface Standing {
  readonly where: string;
  readonly name: string;
  readonly notes: ReadonlyArray<string | false>;
  /** Its sleeping address, woken as it is shown. */
  readonly wakes?: string;
}

/** What the browser shows of a change, in words: where it runs, and what else is to be said of it. */
function standing(now: ShowNow, change: ShowChange): Standing {
  const { number } = change;
  const follow = now.follow(number);
  const view = browserView(now.addresses, undefined, now.read, now.from, { number }, follow);
  switch (view.kind) {
    case "target":
    case "asleep": {
      const { target } = view;
      const drafted = target.kind !== "main" && target.kind !== "preview";
      return {
        where: WHERE[target.kind],
        name: `${change.title}, ${WHERE[target.kind]}`,
        notes: [
          ...siteNotes(target),
          drafted &&
            previewCheckRuns(change) &&
            "it is being checked, and its Draft stands there until its Preview runs",
          drafted &&
            previewFailureKept(change) &&
            "it did not pass its check, and its Draft stands there",
        ],
        ...(view.kind === "asleep" ? { wakes: target.url } : {}),
      };
    }
    case "draft-away": {
      const away = `it ${DRAFT_AWAY_WORDS[view.where]}`;
      return { where: away, name: change.title, notes: [away] };
    }
    case "closed-address":
      return { where: NOTHING_THERE, name: change.title, notes: [NOTHING_THERE] };
    default: {
      const unread = "where it runs is still being read";
      return { where: unread, name: change.title, notes: [unread] };
    }
  }
}

const othersOf = (now: ShowNow, changes: ReadonlyArray<ShowChange>): ReadonlyArray<ShownOther> =>
  changes.slice(0, OTHERS_MOST).map((each) => ({
    number: each.number,
    title: each.title,
    where: standing(now, each).where,
  }));

const isOpen = (change: ShowChange) => changeEnding(change) === undefined;

function showChange(
  now: ShowNow,
  change: ShowChange,
  own: ReadonlyArray<ShowChange>,
  note?: string,
): ShowPlan {
  const { name, notes, wakes } = standing(now, change);
  return shownAs(
    now,
    { kind: "change", number: change.number, ...(wakes === undefined ? {} : { wakes }) },
    name,
    [note, ...notes],
    othersOf(
      now,
      own.filter((each) => isOpen(each) && each !== change),
    ),
  );
}

const numberedIn = (changes: ShowNow["changes"], which: string) => {
  const number = /^(?:#|v\.?|č\.?)?\s*(\d+)$/iu.exec(which)?.[1];
  return number === undefined
    ? undefined
    : changes?.find((change) => change.number === Number(number));
};

/** Those a spoken name fits. An old version of that name does not stand in the way of one still made. */
function fitting(among: ReadonlyArray<ShowChange>, which: string) {
  const words = plain(which).split(/\s+/u);
  const named = among.filter(({ title }) => words.every((word) => plain(title).includes(word)));
  return [undefined, "merged", "ended"]
    .map((ending) => named.filter((each) => changeEnding(each) === ending))
    .find(({ length }) => length > 0);
}

function showNamed(now: ShowNow, which: string, own: ReadonlyArray<ShowChange>): ShowPlan {
  const numbered = numberedIn(now.changes, which);
  if (numbered !== undefined && !own.includes(numbered)) {
    const whose = now.mateName(numbered.mateProjectId);
    return refused(
      whose === undefined
        ? "it is another Mate's, and opens in that Mate's conversation"
        : `it is ${whose}'s, and opens in ${whose}'s conversation`,
    );
  }
  if (numbered !== undefined) return showChange(now, numbered, own);
  const fit = fitting(own, which);
  if (fit?.length === 1) return showChange(now, fit[0]!, own);
  return fit === undefined
    ? refused("no version of this Mate fits that name", othersOf(now, own.filter(isOpen)))
    : refused("several versions fit that name", othersOf(now, fit));
}

/** This Mate's changes, the latest first. */
const ownOf = ({ changes, from }: Pick<ShowNow, "changes" | "from">): ReadonlyArray<ShowChange> =>
  (changes ?? [])
    .filter(
      ({ mateProjectId }) => from.kind === "conversation" && mateProjectId === from.mateProjectId,
    )
    .toSorted((one, other) => Date.parse(other.updatedAt) - Date.parse(one.updatedAt));

/** The version made here now; `begun`: a run goes on that has none yet. */
export type InWork =
  | { readonly is: "change"; readonly change: ShowChange }
  | { readonly is: "begun" | "none" | "unread" };

/** Which change "this one" is: the one answer to what opens and to what a call says is made here. */
export function changeInWork(
  now: Pick<ShowNow, "changes" | "from" | "making" | "worked" | "working">,
): InWork {
  if (now.changes === undefined) return { is: "unread" };
  const own = ownOf(now);
  const worked = own.find(({ number }) => number === now.worked);
  const held = own.find((each) => now.making.includes(each.number) && isOpen(each));
  const change =
    worked !== undefined && isOpen(worked)
      ? worked
      : (held ??
        (worked !== undefined && changeEnding(worked) === "merged" && !now.working
          ? worked
          : undefined));
  if (change !== undefined) return { is: "change", change };
  return { is: now.working ? "begun" : "none" };
}

function showVersion(now: ShowNow, which: string | null): ShowPlan {
  const { from } = now;
  const own = ownOf(now);
  // A Mate in no application has no versions, and its browser still opens its own address.
  const unread = now.changes === undefined;
  if (unread && now.read === "reading") return refused("the versions are still being read");
  if (which !== null)
    return unread ? refused("no versions can be read for this Mate") : showNamed(now, which, own);
  const made = changeInWork(now);
  if (made.is === "change") return showChange(now, made.change, own);
  if (made.is === "begun")
    return refused(
      "the work has only begun, and no version of it runs yet; its app or Stage opens when asked for",
    );
  const nothingMade = unread ? undefined : "nothing is being made in this conversation now";
  const first = firstAddress(
    now.addresses.filter(({ place }) => framedPlace(place)),
    from,
  );
  if (first === undefined)
    return refused(now.read === "reading" ? "it is still being read" : "no version runs yet");
  const change = own.find(({ number }) => number === first.change?.number);
  if (change !== undefined) return showChange(now, change, own, nothingMade);
  return shownAs(now, { kind: "site", url: browserDestination(first).url }, WHERE[first.kind], [
    nothingMade,
    ...siteNotes(first),
  ]);
}

function showPlace(now: ShowNow, word: keyof typeof PLACES): ShowPlan {
  const { from } = now;
  const kind = PLACES[word];
  const there = now.addresses.filter(
    (address) =>
      address.listed &&
      address.kind === kind &&
      (kind !== "main" ||
        (from.kind === "conversation" && address.mate?.projectId === from.mateProjectId)),
  );
  const door = kind === "main" ? now.mergedDoor() : undefined;
  const merged = door === undefined ? undefined : addressRoute(door)?.key;
  const address =
    there.find(({ key, frontDoor }) => frontDoor === true || key === merged) ?? there[0];
  if (address === undefined)
    return refused(now.read === "reading" ? "it is still being read" : "nothing runs there yet");
  return shownAs(
    now,
    { kind: "site", url: browserDestination(address).url },
    there.length > 1 && kind !== "main" ? address.tab : WHERE[kind],
    siteNotes(address),
  );
}

/** What waits for them in a change's review, in its card's own words. */
function reviewNotes(card: ReturnType<ShowNow["card"]>): ReadonlyArray<string | false | undefined> {
  if (card === undefined) return ["whether its button waits there is still being read"];
  const { press, status, stop } = card;
  // A change's review holds no release.
  const offers = (press !== undefined && "offers" in press ? press.offers : []).filter(
    ({ act }) => act !== "open-release",
  );
  return [
    stop === 3 && "it is in production already",
    stop === 2 && "it is merged already, and goes live by the next release",
    offers.length > 0
      ? `theirs to press there: ${listWords(
          offers.map(({ label }) => label),
          "or",
        )}`
      : press !== undefined && "running" in press
        ? `pressed already: ${press.running}`
        : "no button waits for them there now",
    status?.wrong,
    status?.says,
  ];
}

/** Any change the page lists: its review opens over the conversation, whoever's it is. */
function showReview(now: ShowNow, which: string | null): ShowPlan {
  const { changes } = now;
  if (changes === undefined)
    return refused(
      now.read === "reading" ? "the changes are still being read" : "this Mate has no changes",
    );
  const open = (change: ShowChange) =>
    shownAs(now, { kind: "review", number: change.number }, `the review of ${change.title}`, [
      ...reviewNotes(now.card(change.number)),
    ]);
  if (which === null) {
    const made = changeInWork(now);
    if (made.is === "change") return open(made.change);
    return refused(
      made.is === "begun"
        ? "the work has only begun, and there is nothing to accept yet"
        : "nothing is being made in this conversation now",
      othersOf(now, changes.filter(isOpen)),
    );
  }
  const numbered = numberedIn(changes, which);
  if (numbered !== undefined) return open(numbered);
  const fit = fitting(changes, which);
  if (fit?.length === 1) return open(fit[0]!);
  return fit === undefined
    ? refused("no change fits that name", othersOf(now, changes.filter(isOpen)))
    : refused("several changes fit that name", othersOf(now, fit));
}

const NONE_WAITS = "nothing merged waits for a release";
const namesOf = (people: ReadonlyArray<{ readonly name: string }> | null) =>
  people === null || people.length === 0
    ? "somebody else's"
    : `for ${listWords(
        people.map(({ name }) => name),
        "or",
      )}`;

/** The next release's own sheet, where it holds something for them. */
function showRelease(now: ShowNow): ShowPlan {
  const gate = now.gate();
  const open = (note: string) => shownAs(now, { kind: "release" }, "the next release", [note]);
  const asks = "request" in gate && gate.request !== undefined && "they can ask for it there";
  const others = (whose: string) => (asks === false ? refused(whose) : open(`${whose}; ${asks}`));
  switch (gate.g) {
    case "ready":
    case "unknown":
      return open("nothing goes out until they press the release there");
    case "releasing":
      return open("a release is already on its way");
    case "failed":
      return open(
        gate.next === null
          ? "the last release did not get there"
          : "the last release did not get there, and releasing again is theirs to press there",
      );
    case "noProduction": {
      const { first } = gate;
      if (first.kind === "yours" && !first.empty)
        return open("there is no production yet, and putting it live is theirs to press there");
      if (first.kind === "theirs")
        return others(`the first release is ${namesOf(first.releasers)}`);
      if (first.kind === "nobody") return others("nobody may make the first release now");
      return refused(("says" in first ? first.says : undefined) ?? NONE_WAITS);
    }
    case "noRelease":
      return others(gate.says ?? `the release is ${namesOf(gate.releasers)}`);
    case "noReleaser":
      return others("nobody may release it now");
    case "nothing":
    case "released":
      return refused(NONE_WAITS);
    case "held":
      return refused(gate.says);
    case "hidden":
      return refused("they may not see production");
    case "outside":
      return refused("production is not released from here");
    case "unread":
    case "reading":
      return refused("what would be released is still being read");
  }
}

export function planShow(what: string, asked: string | null, now: ShowNow): ShowPlan {
  if (what === "close" && now.review !== null)
    return shownAs(now, { kind: "close-review" }, "what stood there before the review", []);
  if (what === "close")
    return shownAs(now, { kind: "close" }, "the conversation, with the panel closed", []);
  const place = Object.hasOwn(PLACES, what) ? (what as keyof typeof PLACES) : undefined;
  const kind = what === "change" || place !== undefined ? "browser" : pageAskedBy(what);
  const which = asked?.trim() || null;
  if (what === "review") return showReview(now, which);
  if (what === "release") return showRelease(now);
  const page = now.pages.find((each) => each.kind === kind);
  if (page === undefined) return refused("that page is not offered here");
  if (!page.available) return refused(page.unavailableHint);
  if (page.kind !== "browser")
    return shownAs(now, { kind: "page", page: page.kind }, page.label, [
      page.kind === "computer" && COMPUTERS_THERE,
    ]);
  if (now.read === "unavailable") return refused("this application isn't available");
  if (place !== undefined) return showPlace(now, place);
  return showVersion(now, which);
}
