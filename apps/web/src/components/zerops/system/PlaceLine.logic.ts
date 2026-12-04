/**
 * A place — production or a stage — said on one line, the same wherever it stands: its dot, its
 * name, a word as a pill only where something is not calm (Release failed, Down, Releasing v0.1.4,
 * Deploying…), what runs at its address, and the address. A calm place says no
 * state word beside its name: its dot carries it. A place where nothing runs says so, muted.
 *
 * Read from the card's `PlaceLine` (`placeLines`), whose words are the menu chip's.
 *
 * Pure: no React.
 */
import { offered, type AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { ReleaseFailure } from "@t3tools/client-runtime/zerops/releaseFacts";
import { environmentTitle, placeAddress } from "../place/place.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import { PLACE_RUNNING_WORD } from "../SidebarProductionChip.logic";

/** A place's dot tone, as a `Badge` tone: running green, under way blue, broken red, else grey. */
type PlaceTone = "success" | "info" | "danger" | "neutral";

interface PlaceLineView {
  /** "Production"; a stage by its own name, capitalised (`environmentTitle`). */
  readonly title: string;
  readonly tone: PlaceTone;
  /** The not-calm word, as a pill in its tone. */
  readonly pill: { readonly word: string; readonly tone: "danger" | "info" } | undefined;
  /** The calm state's word ("Running"), said only where the line stands without its name. */
  readonly state: string | undefined;
  /** The address owner's words, in order. */
  readonly addressLine: ReadonlyArray<string>;
  /** The status under the place's name, e.g. "Not released yet". */
  readonly facts: ReadonlyArray<string>;
  /** The address it stands for, opened beside the page; none where nothing is deployed. */
  readonly address: AppAddress | undefined;
}

/** Production represents its web service when offered. Each tier keeps its domain preference. */
export function placeLineAddress(
  line: Pick<PlaceLine, "kind" | "addresses">,
): PlaceLineView["address"] {
  const addresses = line.addresses.filter(offered);
  const web = line.kind === "production" ? addresses.filter(({ part }) => part === "web") : [];
  return placeAddress(line.kind, web.length > 0 ? web : addresses);
}

/** A place's line, split into what each density draws (`PlaceLine` component). */
export function placeLineView(line: PlaceLine): PlaceLineView {
  const title = environmentTitle(line.kind, line.name);
  const address = placeLineAddress(line);
  const addressLine = (address ?? line.addresses[0])?.line ?? line.addressVersion?.line ?? [];
  const [first, ...rest] = line.words;
  const place = { title, address, addressLine };
  switch (line.dot) {
    case "running": {
      const calm = first === PLACE_RUNNING_WORD;
      return {
        ...place,
        tone: "success",
        pill: undefined,
        state: calm ? first : undefined,
        facts: calm ? rest : line.words,
      };
    }
    case "failed":
    case "down":
      return {
        ...place,
        tone: "danger",
        pill: first === undefined ? undefined : { word: first, tone: "danger" },
        state: undefined,
        facts: rest,
      };
    case "releasing":
      return {
        ...place,
        tone: "info",
        pill: first === undefined ? undefined : { word: first, tone: "info" },
        state: undefined,
        facts: rest,
      };
    case "none":
    case "unknown":
      return {
        ...place,
        tone: "neutral",
        pill: undefined,
        state: undefined,
        facts: line.words,
      };
  }
}

/** Setup names the kind and standing before the reader opens the place and its actions. */
export function settingsPlaceWords(
  line: PlaceLine,
  view: PlaceLineView,
  releaseFailure: ReleaseFailure | undefined,
  kind: "git" | "outside" | undefined,
): ReadonlyArray<string> {
  if (kind === "outside") return ["Runs outside Mate"];
  if (kind === "git" || line.git !== undefined) return ["Git-delivered", ...line.words];
  if (line.kind === "production" && (line.dot === "failed" || line.dot === "down")) {
    const failed =
      releaseFailure === undefined
        ? line.words
        : [
            ...(line.dot === "down" ? line.words : []),
            `Release ${releaseFailure.tag} ${releaseFailure.kind === "deploy-failed" ? "failed" : "didn't go live"}`,
          ];
    return [...failed, "See what failed"];
  }
  if (line.kind === "production" && line.nothingDeployed) return ["Not live yet"];
  if (line.dot === "running")
    return ["Runs on Zerops", ...view.addressLine.slice(1), ...view.facts];
  return line.words;
}

export function settingsPlaceNote(words: ReadonlyArray<string>, count: number | undefined): string {
  return (
    count === undefined
      ? words
      : [...words, `${count}\u00a0${count === 1 ? "address" : "addresses"}`]
  ).join(" · ");
}

const placeDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** Setup keeps the activation date visible even on the day the release went live. */
export function settingsPlaceMoment(at: string | undefined, prefix = "since "): string | undefined {
  const date = at === undefined ? Number.NaN : Date.parse(at);
  return Number.isFinite(date) ? prefix + placeDay.format(date) : undefined;
}
