import { draftDisposition } from "@t3tools/client-runtime/zerops/draftLook";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { reviewAddresses } from "@t3tools/client-runtime/zerops";
import { RotateCwIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { RightPanelSurface } from "~/rightPanelStore";
import { useOpenReview } from "~/zerops/review";
import { Button } from "~/components/ui/button";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { ChangeName, changeTokenWords } from "./ChangeToken";
import { FramedPage } from "./mateBrowser/FramedPage";
import { PreviewWake } from "./mateBrowser/PreviewWake";
import { useDraftChange } from "~/zerops/useDraftChange";
import { unheldDraftFace, type DraftPaneFace } from "./DraftPanel.logic";

type DraftSurface = Extract<RightPanelSurface, { kind: "draft" }>;

/** The pane's display is also used by the design flow for each state. */
export function DraftPaneView({
  change,
  face,
  onViewAccepted,
  wake,
  frameRefusal,
}: {
  /** The work it shows, named by its token (`ChangeName`), never by its Draft's host. */
  readonly change: ChangeTokenFace;
  readonly face: DraftPaneFace;
  readonly onViewAccepted?: (version: number, from: HTMLElement) => void;
  /** Where its Draft's asleep dev copy stands in for its frame: the Browser's wake (`PreviewWake`). */
  readonly wake?: ReactNode;
  /** The header a design's page refuses framing by; a real page's own Mate is asked. */
  readonly frameRefusal?: string;
}) {
  const frame = face.frame;
  const [reload, setReload] = useState(0);
  const heading = changeTokenWords(change);
  const acceptedVersion = face.acceptedVersion;
  return (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label={heading}>
      <PanelBar>
        <Text className="min-w-0 flex-1" render={<div />} variant="note">
          <ChangeName face={change} />
        </Text>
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
      {wake !== undefined ? (
        wake
      ) : frame !== undefined ? (
        <FramedPage
          address={frame}
          refusal={frameRefusal}
          revision={reload}
          title={heading}
          url={frame.url}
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
  pull,
  token,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly surface: DraftSurface;
  readonly pull: NonNullable<ReturnType<typeof useDraftChange>["pull"]>;
  readonly token: ChangeTokenFace;
}) {
  const disposition = draftDisposition(pull);
  const change = { mateProjectId: pull.mateProjectId, number: pull.number };
  const draft =
    disposition === "open" ? reviewAddresses(addresses, change, { draft: true }).draft : undefined;
  // Asleep, its copy is woken where its frame would load, as the Browser wakes it.
  const sleep = draft?.sleep;
  const openReview = useOpenReview();
  // An accepted Draft points to its review's accepted version; no change opens a Preview.
  const acceptedVersion = pull.may?.includes("review") ? pull.acceptedVersion?.number : undefined;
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
      change={token}
      face={{
        frame: draft,
        line: draft === undefined ? line : undefined,
        reload: draft !== undefined && sleep === undefined,
        ...(acceptedVersion === undefined ? {} : { acceptedVersion }),
      }}
      {...(draft === undefined || sleep === undefined
        ? {}
        : {
            wake: (
              <PreviewWake address={{ ...draft, sleep }} appId={surface.groupId} key={draft.host} />
            ),
          })}
      onViewAccepted={(version, from) => {
        openReview(
          {
            kind: "change",
            groupId: surface.groupId,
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
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly surface: DraftSurface;
}) {
  const { pull, read } = useDraftChange(surface);
  const token = useChangeTokenFace(surface.groupId, { number: surface.number });
  if (pull === undefined) return <DraftPaneView change={token} face={unheldDraftFace(read)} />;
  return <LoadedDraft addresses={addresses} pull={pull} surface={surface} token={token} />;
}

/** Kept mounted across tab switches, so a draft and its in-flight opening remain one pane. */
export function DraftPanels({
  addresses,
  surfaces,
  activeSurfaceId,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly surfaces: readonly RightPanelSurface[];
  readonly activeSurfaceId: string | null;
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
        <DraftPanel addresses={addresses} surface={surface} />
      </div>
    ),
  );
}
