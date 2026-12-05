import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { StageLine } from "@t3tools/client-runtime/zerops/work/stageLine";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { BadgeTone } from "~/components/ui/badge";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { placeLineView } from "~/components/zerops/system/PlaceLine.logic";

type PlaceStanding = Pick<StageLine, "text" | "tone" | "check"> & {
  readonly byline?: string | undefined;
  readonly reason?: string | undefined;
  readonly details?: string | undefined;
};

export interface SettingsPlaceRow {
  readonly id: string | undefined;
  readonly projectId: string | undefined;
  readonly title: string;
  readonly kind: PlaceLine["kind"];
  readonly platform: string | undefined;
  readonly tone: BadgeTone;
  readonly text: string;
  readonly reason: string | undefined;
  readonly check: StageLine["check"];
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly hidden?: boolean;
}

/** Present the owner's standing and use the shared inventory line where it answers alone. */
export function settingsPlaceRow(
  line: PlaceLine,
  input: {
    readonly projectId: string | undefined;
    readonly standing?: PlaceStanding | undefined;
    readonly outside?: boolean | undefined;
    readonly withheld?: string | null | undefined;
    readonly branch?: string | undefined;
  },
): SettingsPlaceRow {
  const { projectId, standing, branch, outside = false, withheld } = input;
  const view = placeLineView(line);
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
          : projectId === undefined
            ? undefined
            : "Zerops",
    tone:
      withheld != null
        ? "warning"
        : standing?.tone === "busy"
          ? "info"
          : standing?.tone === "failed"
            ? "danger"
            : view.tone,
    text: withheld ?? standing?.text ?? line.words.join(" · "),
    reason:
      [standing?.byline, standing?.details ?? standing?.reason].filter(Boolean).join(" · ") ||
      undefined,
    check: standing?.check,
    addresses: withheld == null ? line.addresses : [],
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
    platform: undefined,
    tone,
    text,
    reason: undefined,
    check: undefined,
    addresses: [],
    hidden,
  };
}
