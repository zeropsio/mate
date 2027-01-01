/**
 * A place — production or a stage — said on one line, the same wherever it stands: its dot, its
 * name, a word as a pill only where something is not calm (Release failed, Down, v0.1.4 goes live,
 * Deploying…), what runs at its address, and the address. A calm place says no
 * state word beside its name: its dot carries it. A place where nothing runs says so, muted.
 *
 * The owner supplies the words, title and address. This view places them at each density.
 *
 * Pure: no React.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { firstAddress } from "@t3tools/client-runtime/zerops";
import {
  environmentTitle,
  GOES_LIVE,
  runsWords,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import { keyGapOnLine, type PlaceLine } from "../projects/projectCard.logic";

/** A place's dot tone, as a `Badge` tone: running green, under way blue, missing a value amber, broken red, else grey. */
type PlaceTone = "success" | "info" | "warning" | "danger" | "neutral";

interface PlaceLineView {
  /** "Production"; a stage by its own name, capitalised (`environmentTitle`). */
  readonly title: string;
  readonly tone: PlaceTone;
  /**
   * The not-calm word, as a pill in its tone. `folds` is the end of a release's words a narrow
   * line leaves out beside the run's meter: the version before it reads whole, never cut.
   */
  readonly pill:
    | {
        readonly word: string;
        readonly folds?: string | undefined;
        readonly tone: "danger" | "warning" | "info";
      }
    | undefined;
  /** The calm state's word ("Running"), said only where the line stands without its name. */
  readonly state: string | undefined;
  /** The address owner's words, in order. */
  readonly addressLine: ReadonlyArray<string>;
  /** The status under the place's name, e.g. "Not released yet". */
  readonly facts: ReadonlyArray<string>;
  /** The address it stands for, opened beside the page; none where nothing is deployed. */
  readonly address: AppAddress | undefined;
}

/** A place's line, split into what each density draws (`PlaceLine` component). */
export function placeLineView(line: PlaceLine): PlaceLineView {
  const title = environmentTitle(line.kind, line.name);
  const address = firstAddress(line.addresses, { kind: "application" });
  const addressLine = (address ?? line.addresses[0])?.line ?? line.addressVersion?.line ?? [];
  // A fact the address's own line already says is not said again as the place's status: the same
  // word, or that the place runs the version the line shows.
  const said = new Set(
    addressLine.slice(1).flatMap((word) => [word.toLowerCase(), runsWords(word).toLowerCase()]),
  );
  const [first, ...rest] = line.words.filter((word) => !said.has(word.toLowerCase()));
  const place = { title, address, addressLine };
  switch (line.dot) {
    case "running": {
      // The line has room for one sentence: the version put there by hand is named on its page.
      if (line.byHand !== undefined)
        return {
          ...place,
          addressLine: addressLine.slice(0, 1),
          tone: "success",
          pill: undefined,
          state: undefined,
          facts: [line.byHand],
        };
      const calm = first === "Running" || first === "Live";
      return {
        ...place,
        tone: "success",
        pill: undefined,
        state: calm ? first : undefined,
        facts: calm ? rest : first === undefined ? [] : [first, ...rest],
      };
    }
    case "lacking":
      // Missing a value, it cannot serve: what runs there is not said. Without its key it serves on.
      return {
        ...place,
        addressLine:
          keyGapOnLine(line) && line.lacks === undefined ? addressLine : addressLine.slice(0, 1),
        tone: "warning",
        // Where the line is narrow, "Missing" alone, and the value it names beside it.
        pill:
          first === undefined
            ? undefined
            : {
                word: first,
                tone: "warning",
                folds: first.startsWith("Missing ") ? first.slice(first.indexOf(" ")) : undefined,
              },
        state: undefined,
        facts: rest,
      };
    case "failed":
    case "down":
      return {
        ...place,
        tone: "danger",
        pill: first === undefined ? undefined : { word: first, tone: "danger" },
        state: undefined,
        facts: rest,
      };
    case "releasing": {
      // The version its pill says is on its way is the only one said: the one it replaces crowds it
      // out of a narrow row, and Zerops names the new one before the release has passed.
      return {
        ...place,
        addressLine: addressLine.slice(0, 1),
        tone: "info",
        pill:
          first === undefined
            ? undefined
            : {
                word: first,
                folds: line.run !== undefined && first.endsWith(GOES_LIVE) ? GOES_LIVE : undefined,
                tone: "info",
              },
        state: undefined,
        facts: rest,
      };
    }
    case "none":
    case "unknown":
      return {
        ...place,
        tone: "neutral",
        pill: undefined,
        state: undefined,
        facts: first === undefined ? [] : [first, ...rest],
      };
  }
}
