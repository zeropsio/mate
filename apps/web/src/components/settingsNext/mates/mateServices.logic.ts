/**
 * A Mate's services as its list names them: each row first says what it is for the Mate, its
 * technical name second, and how it stands in the words the address tiles use.
 */
import type { MateService } from "@t3tools/client-runtime/data/projections/place";
import type { PreviewHost } from "@t3tools/client-runtime/zerops/changeSites";
import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { platformLabel, serviceStands } from "@t3tools/client-runtime/zerops/platformStatus";

import type { BandServiceRow } from "../places/places.logic";

/** What a Mate's services list knows besides its rows. */
export interface MateServiceFacts {
  /** The Mate's name: its computer's row reads "<name>'s computer". */
  readonly mate: string;
  /** The version its computer runs, where it is known. */
  readonly version: string | undefined;
  /** Its main's and its changes' previews from its runs report (`matePreviewHosts`); none while unread. */
  readonly previews: ReadonlyArray<PreviewHost> | undefined;
  /**
   * Its services by what they are (`mateServices`): which one is its computer, which its pools,
   * and each one's last day of use.
   */
  readonly roles:
    | ReadonlyArray<Pick<MateService, "serviceId" | "mark" | "status" | "trend">>
    | undefined;
}

export const MATE_SERVICE_WORDS = {
  computer: (mate: string) => `${mate}'s computer`,
  pool: "Draft pool",
  mainPreview: MAIN_PREVIEW_WORDS.section,
  preview: (change: number) => `${PLACE_WORDS.preview} of #${change}`,
  /** The version its computer runs is the Mate's own, not its service's (zcp). */
  version: (version: string) => `Mate ${version}`,
} as const;

/**
 * How a service that is not stopped stands, by Zerops' word: running, the platform's own word while
 * it is on its way or failed, and nothing where nobody knows. A container that is up is no proof a
 * preview runs (`proven` false): it may hold none of its code, and only its run tells.
 */
function serviceStanding(
  status: MateService["status"] | undefined,
  proven: boolean,
): BandServiceRow["standing"] {
  const stands = serviceStands(status);
  if (status === undefined || stands === "not known") return undefined;
  if (stands === "running")
    return proven ? { mark: "running", words: CHANGE_SITES_WORDS.running } : undefined;
  const words = platformLabel(status);
  if (stands === "failed") return { mark: "failed", words };
  return { mark: stands === "empty" ? "unknown" : "busy", words };
}

/**
 * A Mate's services list (`bandServiceRows`) named by role: its computer (with "Mate <version>"
 * after its hostname), its Draft pools, its main's previews, its changes' own, then the rest as they were,
 * each with its hostname under the role. How each stands: a preview as its run says,
 * unless Zerops says a run told as running is stopped; a stopped
 * pool is asleep, since a Draft wakes it; any other stopped service is stopped; one that runs is
 * running, and any other says what Zerops does to it (`serviceStanding`). A row with nothing to run (the core, what no service holds) says nothing.
 */
export function mateServiceLines(
  rows: ReadonlyArray<BandServiceRow>,
  facts: MateServiceFacts,
): ReadonlyArray<BandServiceRow> {
  const named = rows.map((row, index) => {
    if (row.kind === undefined) return { rank: 4, index, row };
    const preview = facts.previews?.find(({ host }) => host === row.name);
    const role = facts.roles?.find(({ serviceId }) => serviceId === row.serviceId);
    const mark = role?.mark ?? row.mark;
    const [rank, name, detail] =
      mark === "computer"
        ? [
            0,
            MATE_SERVICE_WORDS.computer(facts.mate),
            facts.version === undefined
              ? row.name
              : `${row.name} · ${MATE_SERVICE_WORDS.version(facts.version)}`,
          ]
        : mark === "pool"
          ? [1, MATE_SERVICE_WORDS.pool, row.name]
          : preview === undefined
            ? [4, row.name, undefined]
            : preview.change === undefined
              ? [2, MATE_SERVICE_WORDS.mainPreview, row.name]
              : [3, MATE_SERVICE_WORDS.preview(preview.change), row.name];
    // A stopped Mate reports no more: its last word on a run stands under Zerops' word.
    const told = preview?.mark === "running" && row.stopped ? undefined : preview;
    const standing =
      told !== undefined && told.words !== undefined
        ? { mark: told.mark, words: told.words }
        : !row.stopped
          ? serviceStanding(role?.status, preview === undefined)
          : mark === "pool"
            ? { mark: "asleep" as const, words: CHANGE_SITES_WORDS.asleep }
            : { mark: "stopped" as const, words: CHANGE_SITES_WORDS.stopped };
    return {
      rank,
      index,
      row: { ...row, name, mark, detail, standing, trend: role?.trend },
    };
  });
  return named
    .toSorted((left, right) => left.rank - right.rank || left.index - right.index)
    .map(({ row }) => row);
}
