import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { GroupFlowStop } from "@t3tools/client-runtime/zerops/groupFlow";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { StageLine } from "@t3tools/client-runtime/zerops/work/stageLine";
import { gitTokenGuide } from "@t3tools/shared/gitTokenGuide";
import type { BadgeTone } from "~/components/ui/badge";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { fixProblemOf, placeStateWord } from "~/components/zerops/SidebarProductionChip.logic";
import { placeLineView } from "~/components/zerops/system/PlaceLine.logic";
import type { FixProblem } from "~/zerops/fixRequest";

import type { ValuesPanelKind } from "../values/values.logic";

type PlaceStanding = Pick<StageLine, "text" | "tone" | "check"> & {
  readonly byline?: string | undefined;
  readonly reason?: string | undefined;
  readonly details?: string | undefined;
};

export type SettingsPlaceState = "running" | "failing" | "not-deployed" | "outside" | "other";

export type FailedDeploy =
  | { readonly kind: "check"; readonly url: string }
  | { readonly kind: "place"; readonly id: string };

interface GitBranchLink {
  readonly repo: string;
  readonly host: "GitHub" | "GitLab";
  readonly href: string;
}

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
  readonly versionLabel?: string | undefined;
  readonly branch?: string | undefined;
  readonly since?: string | undefined;
  readonly brought?: string | undefined;
  readonly down?: boolean | undefined;
  readonly problem?: FixProblem | undefined;
  readonly failedDeploy?: FailedDeploy | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly git?: {
    readonly branch: string;
    readonly links: ReadonlyArray<GitBranchLink>;
  };
  readonly hidden?: boolean;
  readonly slot?: boolean;
}

function gitBranchLinks(branch: string, delivery: PlaceLine["git"]): ReadonlyArray<GitBranchLink> {
  const ref = branch.split("/").map(encodeURIComponent).join("/");
  return (delivery?.repositories ?? []).flatMap(({ repo, confirmed }) => {
    if (confirmed === undefined) return [];
    const remote = confirmed.remote.url;
    const guide = gitTokenGuide(remote, "");
    if (guide.kind !== "guide" || guide.host === "unknown") return [];
    const host = guide.host === "github" ? "GitHub" : "GitLab";
    const tree = guide.host === "github" ? "tree" : "-/tree";
    return [{ repo, host, href: `${new URL(remote).origin}/${guide.repository}/${tree}/${ref}` }];
  });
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
    readonly gitBranch?: string | undefined;
    readonly stage?: GroupFlowStop | undefined;
    readonly version?: string | undefined;
    readonly since?: string | undefined;
    readonly overviewSince?: string | undefined;
    readonly brought?: string | undefined;
    readonly fix?: Omit<Parameters<typeof fixProblemOf>[0], "name"> | undefined;
  },
): SettingsPlaceRow {
  const { projectId, standing, gitBranch, stage, outside = false, withheld, fix, since } = input;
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
  const git =
    gitBranch === undefined
      ? undefined
      : { branch: gitBranch, links: gitBranchLinks(gitBranch, line.git) };
  const stageBranch = git === undefined && stage?.source !== "—" ? stage?.source : undefined;
  const deploying = stage?.state === "deploying" && line.dot === "releasing";
  const deployingText = deploying
    ? [
        ["Deploying", stage.version?.branch ?? stageBranch].filter(Boolean).join(" "),
        stage.version?.commit,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  // Runtime gives the current outage. The failed deploy's time belongs to the deploy.
  const downWithFailedDeploy = fix?.chip.state === "down" && fix.failure?.kind === "deploy-failed";
  const standingText = standing?.text ?? line.words.join(" · ");
  const version = stage?.version?.label ?? input.version;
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
    platform: outside ? "Outside Mate" : undefined,
    state,
    tone:
      withheld != null
        ? "warning"
        : state === "failing"
          ? "danger"
          : deploying
            ? "warning"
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
            : downWithFailedDeploy
              ? "Down · the last deploy failed"
              : (deployingText ?? standingText)),
    reason: input.slot
      ? "Production is where people use it. A Mate puts it live once there is code."
      : [standing?.byline, standing?.details ?? fix?.failure?.error ?? standing?.reason]
          .filter(Boolean)
          .join(" · ") || undefined,
    version:
      withheld != null
        ? undefined
        : [deploying ? undefined : stageBranch, deploying ? undefined : version, since, run]
            .filter(Boolean)
            .join(" · "),
    versionLabel: withheld != null || deploying ? undefined : version,
    branch: withheld != null ? undefined : (gitBranch ?? stageBranch),
    since: withheld != null ? undefined : (input.overviewSince ?? since),
    brought: withheld != null ? undefined : input.brought,
    down: fix?.chip.state === "down",
    problem,
    failedDeploy,
    addresses: withheld == null ? line.addresses : [],
    ...(git === undefined ? {} : { git }),
    ...(input.slot ? { slot: true } : {}),
  };
}

export function placesDraftRead({
  rows,
  settled,
}: {
  readonly rows: DraftModeRows | undefined;
  readonly settled: boolean;
}) {
  const chosen = rows?.rows.find(({ chosen }) => chosen);
  if (rows !== undefined && chosen !== undefined) {
    return { kind: "known", mode: chosen.mode, rows } as const;
  }
  if (settled || rows !== undefined) return { kind: "unavailable" } as const;
  return { kind: "reading" } as const;
}

export function placeAddressSummary(kind: SettingsPlaceRow["kind"], read: PlaceAddresses) {
  if (read.state !== "ready") return undefined;
  const off = read.zerops.filter(({ on }) => !on).length;
  const ports = read.portsState === "ready" ? read.ports.length : 0;
  return (
    [
      off === 0
        ? undefined
        : off === 1
          ? "1 Zerops address is off"
          : `${off} Zerops addresses are off`,
      ports === 0 ? undefined : `${ports} ${ports === 1 ? "port" : "ports"} open`,
    ]
      .filter(Boolean)
      .join(" · ") ||
    (kind === "production" && read.domains.length === 0 ? "No domain of your own yet" : undefined)
  );
}

/** Which verbs Places shows after the account, place and Vault owners have supplied their offers. */
export function placesOffers(input: {
  readonly structure: boolean;
  readonly stageAvailable?: boolean | undefined;
  readonly drafts?: DraftModeRows | undefined;
  readonly place?:
    | {
        readonly state: SettingsPlaceState;
        readonly vault: ValuesPanelKind | undefined;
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
