import { PHASE_WORDS, WORK_PLACE_WORDS } from "@t3tools/client-runtime/zerops";

import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";

import { environmentTitle } from "../place/place.logic";
import { PreviewFrame } from "../preview/PreviewFrame";
import { previewWindowView } from "../previewWindow/previewWindow.logic";
import type { PlaceLine } from "../projects/projectCard.logic";
import type { useApplicationPlaces } from "../system/useApplicationPlaces";

export function PlaceLook({
  groupId,
  groupRead,
  host,
  onBack,
  place,
  tab,
}: {
  readonly groupId: string;
  readonly groupRead: ReturnType<typeof useApplicationPlaces>["groupRead"];
  readonly host: string;
  readonly onBack: () => void;
  readonly place: PlaceLine | undefined;
  readonly tab: "stage" | "production";
}) {
  const source = usePreviewWindowSource();
  const view = previewWindowView(
    place?.addresses ?? [],
    host,
    groupRead === "known" ? "ready" : groupRead,
    { kind: "application" },
  );
  const [, version, since] =
    place?.addressVersion?.line ?? (view.kind === "target" ? view.target.line : []);
  const placeTitle =
    place === undefined ? WORK_PLACE_WORDS.stage : environmentTitle(place.kind, place.name);
  const summary =
    tab === "stage"
      ? `${placeTitle} · ${WORK_PLACE_WORDS.runsMerged}`
      : [version, since === undefined ? undefined : `since ${since}`].filter(Boolean).join(" · ");
  return (
    <PreviewFrame
      back={{ label: PHASE_WORDS[tab], go: onBack }}
      fullPage={previewWindowLocation(groupId, host, source)}
      size="panel"
      version={summary}
      view={view}
    />
  );
}
