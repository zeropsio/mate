import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { StageLine } from "@t3tools/client-runtime/zerops/work/stageLine";
import type { BadgeTone } from "~/components/ui/badge";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { fixProblemOf, placeStateWord } from "~/components/zerops/SidebarProductionChip.logic";
import { placeLineView } from "~/components/zerops/system/PlaceLine.logic";
import type { FixProblem } from "~/zerops/fixRequest";

import type { ValuesPanel } from "../values/values.logic";

type PlaceStanding = Pick<StageLine, "text" | "tone" | "check"> & {
  readonly byline?: string | undefined;
  readonly reason?: string | undefined;
  readonly details?: string | undefined;
};

export type SettingsPlaceState = "running" | "failing" | "not-deployed" | "outside" | "other";

export type FailedDeploy =
  | { readonly kind: "check"; readonly url: string }
  | { readonly kind: "place"; readonly id: string };

export interface SettingsPlaceRow {
  readonly id: string | undefined;
  readonly projectId: string | undefined;
  readonly title: string;
  readonly kind: PlaceLine["kind"];
  readonly platform?: string | undefined;
  readonly state: SettingsPlaceState;
  readonly tone: BadgeTone;
  readonly text: string;
  readonly reason?: string | undefined;
  readonly version?: string | undefined;
  readonly brought?: string | undefined;
  readonly problem?: FixProblem | undefined;
  readonly failedDeploy?: FailedDeploy | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly git?: boolean;
  readonly hidden?: boolean;
  readonly slot?: boolean;
}

/** Present the owner's standing and use the shared inventory line where it answers alone. */
export function settingsPlaceRow(
  line: PlaceLine,
  input: {
    readonly projectId: string | undefined;
    readonly standing?: PlaceStanding | undefined;
    readonly outside?: boolean | undefined;
    readonly slot?: boolean | undefined;
    readonly withheld?: string | null | undefined;
    readonly branch?: string | undefined;
    readonly version?: string | undefined;
    readonly since?: string | undefined;
    readonly brought?: string | undefined;
    readonly fix?: Omit<Parameters<typeof fixProblemOf>[0], "name"> | undefined;
  },
): SettingsPlaceRow {
  const { projectId, standing, branch, outside = false, withheld, fix, version, since } = input;
  const view = placeLineView(line);
  const state: SettingsPlaceState =
    withheld != null
      ? "other"
      : outside
        ? "outside"
        : line.trouble || standing?.tone === "failed"
          ? "failing"
          : line.nothingDeployed === true
            ? "not-deployed"
            : line.dot === "running"
              ? "running"
              : "other";
  const serving = line.kind === "production" ? fix?.chip.version : fix?.serving;
  const stageBranch = line.kind === "stage" && line.git === undefined ? branch : undefined;
  const run =
    serving === undefined || version === undefined || serving === version
      ? undefined
      : `runs ${serving}`;
  const problem =
    state === "failing" && fix !== undefined
      ? fixProblemOf({ ...fix, name: line.name })
      : undefined;
  const failedDeploy =
    standing?.check !== undefined
      ? { kind: "check" as const, url: standing.check.url }
      : projectId !== undefined &&
          line.projectId !== undefined &&
          (fix?.failure?.kind === "deploy-failed" ||
            (fix?.chip.state === "failed" && fix.failure === undefined))
        ? { kind: "place" as const, id: line.projectId }
        : undefined;
  return {
    id: line.projectId ?? (outside ? "outside-production" : undefined),
    projectId,
    title: view.title,
    kind: line.kind,
    platform:
      line.git !== undefined
        ? branch === undefined
          ? "Git branch"
          : `Git branch ${branch}`
        : outside
          ? "Outside Mate"
          : undefined,
    state,
    tone:
      withheld != null
        ? "warning"
        : state === "failing"
          ? "danger"
          : standing?.tone === "busy"
            ? "info"
            : view.tone,
    text:
      withheld ??
      (input.slot
        ? "Not live yet"
        : state === "running" && fix !== undefined
          ? placeStateWord(fix.chip.label, fix.chip.state)
          : fix?.failure !== undefined && fix.chip.state === "failed"
            ? placeStateWord(fix.chip.label, fix.chip.state)
            : (standing?.text ?? line.words.join(" · "))),
    reason: input.slot
      ? "Production is where people use it. A Mate puts it live once there is code."
      : [standing?.byline, standing?.details ?? fix?.failure?.error ?? standing?.reason]
          .filter(Boolean)
          .join(" · ") || undefined,
    version:
      withheld != null ? undefined : [stageBranch, version, since, run].filter(Boolean).join(" · "),
    brought: withheld != null ? undefined : input.brought,
    problem,
    failedDeploy,
    addresses: withheld == null ? line.addresses : [],
    ...(line.git === undefined ? {} : { git: true }),
    ...(input.slot ? { slot: true } : {}),
  };
}

/** Which verbs Places shows after the account, place and Vault owners have supplied their offers. */
export function placesOffers(input: {
  readonly structure: boolean;
  readonly stageAvailable?: boolean | undefined;
  readonly drafts?: DraftModeRows | undefined;
  readonly place?:
    | {
        readonly state: SettingsPlaceState;
        readonly domainAvailable: boolean;
        readonly vault: ValuesPanel["kind"] | undefined;
        readonly fix?: { readonly mate: string; readonly problem: FixProblem } | undefined;
        readonly failedDeploy?: FailedDeploy | undefined;
      }
    | undefined;
}) {
  const { structure, stageAvailable, drafts, place } = input;
  const fix = place?.state === "failing" ? place.fix : undefined;
  return {
    fix,
    failedDeploy: fix === undefined ? undefined : place?.failedDeploy,
    addDomain: structure && place?.domainAvailable === true && place.state !== "outside",
    addStage: structure && stageAvailable === true,
    changeDrafts:
      structure &&
      drafts !== undefined &&
      (drafts.newWorkStart !== undefined ||
        drafts.rows.some(({ offered, chosen }) => offered && !chosen)),
    vault: place?.state === "outside" ? undefined : place?.vault,
  };
}

export function placePlaceholder(
  id: string,
  kind: SettingsPlaceRow["kind"],
  text: string,
  tone: BadgeTone,
  hidden = false,
): SettingsPlaceRow {
  return {
    id,
    projectId: undefined,
    title: environmentTitle(kind),
    kind,
    state: "other",
    tone,
    text,
    addresses: [],
    hidden,
  };
}
