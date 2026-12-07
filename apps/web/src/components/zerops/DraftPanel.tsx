import { draftDisposition } from "@t3tools/client-runtime/zerops/draftLook";
import { draftAddressLine } from "@t3tools/client-runtime/zerops";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { reviewAddresses } from "@t3tools/client-runtime/zerops/appAddresses";
import { RotateCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";
import { useOpenAddress } from "~/zerops/openInMatePanel";
import { useWorkChange } from "~/zerops/useAppWork";
import { useOpenReview } from "~/zerops/review";
import { Button } from "~/components/ui/button";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import { useDraftChange } from "./review/reviewReads";
import { draftPaneHandover, unheldDraftFace, type DraftPaneFace } from "./DraftPanel.logic";

type DraftSurface = Extract<RightPanelSurface, { kind: "draft" }>;

/** The pane's display is also used by the design flow for each state. */
export function DraftPaneView({
  addressLine,
  face,
  onViewAccepted,
}: {
  readonly addressLine: ReadonlyArray<string>;
  readonly face: DraftPaneFace;
  readonly onViewAccepted?: (version: number, from: HTMLElement) => void;
}) {
  const frame = face.frame;
  const [reload, setReload] = useState(0);
  const heading = addressLine.join(" · ");
  const acceptedVersion = face.acceptedVersion;
  return (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label={heading}>
      <PanelBar>
        <div className="min-w-0 flex-1">
          <Text data-address-version-line="" title={heading} truncate variant="note">
            {heading}
          </Text>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Reload draft"
          disabled={!face.reload}
          onClick={() => setReload((count) => count + 1)}
        >
          <RotateCwIcon />
        </Button>
      </PanelBar>
      {frame !== undefined ? (
        <iframe
          key={reload}
          title={heading}
          src={frame}
          className="min-h-0 w-full flex-1 border-0 bg-background"
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="p-4">
          {face.line === undefined ? null : (
            <Text render={<p />} variant="description">
              {face.line}
            </Text>
          )}
          {acceptedVersion !== undefined && onViewAccepted !== undefined ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={(event) => onViewAccepted(acceptedVersion, event.currentTarget)}
            >
              View accepted version
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function LoadedDraft({
  addresses,
  surface,
  threadRef,
  active,
  pull,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly surface: DraftSurface;
  readonly threadRef: ScopedThreadRef;
  readonly active: boolean;
  readonly pull: NonNullable<ReturnType<typeof useDraftChange>["pull"]>;
}) {
  const disposition = draftDisposition(pull);
  const change = { mateProjectId: pull.mateProjectId, repo: pull.repository, number: pull.number };
  const title = workTitleOf(pull, useWorkChange(surface.groupId, change));
  const draft =
    disposition === "open" ? reviewAddresses(addresses, change, { draft: true }).draft : undefined;
  const openAddress = useOpenAddress();
  const openReview = useOpenReview();
  const handover = active
    ? draftPaneHandover(disposition, addresses, change, pull.acceptedVersion)
    : undefined;
  useEffect(() => {
    if (handover === undefined) return;
    openAddress(surface.groupId, handover.key, handover.url, threadRef);
    useRightPanelStore.getState().closeSurface(threadRef, surface.id);
  }, [handover, openAddress, surface.groupId, surface.id, threadRef]);
  const acceptedVersion =
    handover === undefined && pull.may?.includes("review")
      ? pull.acceptedVersion?.number
      : undefined;
  const line =
    disposition === "accepted"
      ? "This draft has been accepted."
      : disposition === "dropped"
        ? "This draft has ended."
        : disposition === "unread"
          ? "Reading this draft…"
          : "This draft has no reported site.";
  return (
    <DraftPaneView
      addressLine={draft?.line ?? draftAddressLine({ title, number: pull.number }, false)}
      face={{
        frame: draft?.url,
        line: draft === undefined ? line : undefined,
        reload: draft !== undefined,
        ...(acceptedVersion === undefined ? {} : { acceptedVersion }),
      }}
      onViewAccepted={(version, from) => {
        openReview(
          {
            kind: "change",
            groupId: surface.groupId,
            repository: surface.repository,
            number: surface.number,
          },
          { from, version },
        );
      }}
    />
  );
}

function DraftPanel({
  addresses,
  surface,
  threadRef,
  active,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly surface: DraftSurface;
  readonly threadRef: ScopedThreadRef;
  readonly active: boolean;
}) {
  const { pull, read } = useDraftChange(surface);
  if (pull === undefined)
    return (
      <DraftPaneView
        addressLine={draftAddressLine({ number: surface.number }, false)}
        face={unheldDraftFace(read)}
      />
    );
  return (
    <LoadedDraft
      active={active}
      addresses={addresses}
      pull={pull}
      surface={surface}
      threadRef={threadRef}
    />
  );
}

/** Kept mounted across tab switches, so a draft and its in-flight opening remain one pane. */
export function DraftPanels({
  addresses,
  surfaces,
  activeSurfaceId,
  threadRef,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly surfaces: readonly RightPanelSurface[];
  readonly activeSurfaceId: string | null;
  readonly threadRef: ScopedThreadRef;
}) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    setOpened((before) => {
      const next = new Set(
        [...before].filter((id) => surfaces.some((surface) => surface.id === id)),
      );
      if (
        activeSurfaceId !== null &&
        surfaces.some((surface) => surface.kind === "draft" && surface.id === activeSurfaceId)
      )
        next.add(activeSurfaceId);
      return next.size === before.size && [...next].every((id) => before.has(id)) ? before : next;
    });
  }, [activeSurfaceId, surfaces]);
  return surfaces.map((surface) =>
    surface.kind !== "draft" ||
    (surface.id !== activeSurfaceId && !opened.has(surface.id)) ? null : (
      <div
        key={surface.id}
        className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}
      >
        <DraftPanel
          active={surface.id === activeSurfaceId}
          addresses={addresses}
          surface={surface}
          threadRef={threadRef}
        />
      </div>
    ),
  );
}
