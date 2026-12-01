import { draftDisposition } from "@t3tools/client-runtime/zerops/draftLook";
import { displayChangeTitle, draftAddressLine } from "@t3tools/client-runtime/zerops";
import { useAtomValue } from "@effect/atom-react";
import { makeDraftPreviewWire } from "@t3tools/client-runtime/data";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { RotateCwIcon } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { connectionAtomRuntime } from "~/connection/runtime";
import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";
import { useMateNames, useProjectFlows } from "~/zerops/projectFlows";
import { useOpenReview } from "~/zerops/review";
import { Button } from "~/components/ui/button";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import { useDraftChange, useMatePreviews } from "./review/reviewReads";
import {
  draftPane,
  draftPaneFace,
  draftPaneHandover,
  sameCopy,
  unheldDraftFace,
  type DraftPaneFace,
  type DraftPaneState,
} from "./DraftPanel.logic";

const registryAtom = connectionAtomRuntime.atom(
  Effect.map(EnvironmentRegistry, (registry) => registry),
);
type DraftSurface = Extract<RightPanelSurface, { kind: "draft" }>;

/** The pane's display is also used by the design flow for each state. */
export function DraftPaneView({
  addressLine,
  face,
  onReload,
  onRetry,
  onViewAccepted,
}: {
  readonly addressLine: ReadonlyArray<string>;
  readonly face: DraftPaneFace;
  readonly onReload: () => void;
  readonly onRetry: () => void;
  readonly onViewAccepted?: (version: number, from: HTMLElement) => void;
}) {
  const frame = face.frame;
  const heading = addressLine.join(" · ");
  const acceptedVersion = face.acceptedVersion;
  const sandbox =
    "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" +
    (frame !== undefined &&
    typeof window !== "undefined" &&
    new URL(frame).origin !== window.location.origin
      ? " allow-same-origin"
      : "");
  return (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label={heading}>
      <PanelBar>
        <div className="min-w-0 flex-1">
          <Text data-address-version-line="" title={heading} truncate variant="note">
            {heading}
          </Text>
          {face.stateLine !== undefined ? (
            <Text render={<div />} variant="description">
              {face.stateLine}
            </Text>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Reload draft"
          disabled={!face.reload}
          onClick={onReload}
        >
          <RotateCwIcon />
        </Button>
      </PanelBar>
      {frame !== undefined ? (
        <iframe
          title={heading}
          src={frame}
          className="min-h-0 w-full flex-1 border-0 bg-background"
          sandbox={sandbox}
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="p-4">
          {face.line === undefined ? null : (
            <Text render={<p />} variant="description">
              {face.line}
            </Text>
          )}
          {face.retry ? (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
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
  surface,
  threadRef,
  active,
  pull,
}: {
  readonly surface: DraftSurface;
  readonly threadRef: ScopedThreadRef;
  readonly active: boolean;
  readonly pull: NonNullable<ReturnType<typeof useDraftChange>["pull"]>;
}) {
  const { environmentId } = threadRef;
  const apps = useMemo(() => [surface.groupId], [surface.groupId]);
  const flow = useProjectFlows(apps).flows.get(surface.groupId);
  const { app, draft } = useMatePreviews(
    surface.groupId,
    pull.mateProjectId,
    flow?.mateTier,
    pull.repository,
    pull.repositoryUrl,
    draftDisposition(pull),
    pull.mateGone === true,
    pull.branch,
  );
  const mateName = useMateNames().get(pull.mateProjectId) ?? "the Mate";
  const openReview = useOpenReview();
  const handover = active ? draftPaneHandover(draft, app) : undefined;
  useEffect(() => {
    if (handover === undefined) return;
    const panel = useRightPanelStore.getState();
    panel.openService(threadRef, handover.service, handover.url);
    panel.closeSurface(threadRef, surface.id);
  }, [handover, surface.id, threadRef]);
  const acceptedVersion =
    handover === undefined && pull.may?.includes("review")
      ? pull.acceptedVersion?.number
      : undefined;
  const registry = Option.getOrUndefined(AsyncResult.value(useAtomValue(registryAtom)));
  const [state, dispatch] = useReducer(draftPane, { kind: "idle" });
  const mountHandled = useRef(false);
  const started = useRef<DraftPaneState | null>(null);
  useEffect(() => {
    if (mountHandled.current || draft.kind !== "openable") return;
    mountHandled.current = true;
    dispatch({ type: "mount", copy: draft.copy });
  }, [draft]);
  useEffect(() => {
    if (
      state.kind !== "ended" &&
      (draft.kind === "accepted" ||
        draft.kind === "dropped" ||
        draft.kind === "unavailable" ||
        (draft.kind === "openable" && "copy" in state && !sameCopy(state.copy, draft.copy)))
    )
      dispatch({ type: "invalidate", inFlight: started.current === state });
  }, [draft, state]);
  useEffect(() => {
    if (
      state.kind !== "opening" ||
      state.invalidated === true ||
      draft.kind !== "openable" ||
      !sameCopy(state.copy, draft.copy) ||
      registry === undefined ||
      started.current === state
    )
      return;
    started.current = state;
    void makeDraftPreviewWire(registry)(environmentId, state.copy).then(
      (answer) => dispatch({ type: "answer", answer }),
      (error: unknown) =>
        dispatch({
          type: "error",
          reason: error instanceof Error ? error.message : "The draft could not be opened.",
        }),
    );
  }, [state, draft, registry, environmentId]);
  return (
    <DraftPaneView
      addressLine={draftAddressLine(
        { title: displayChangeTitle(pull), number: pull.number },
        draft.kind === "openable" && draft.copy.kind === "lease",
      )}
      face={draftPaneFace(draft, state, mateName, acceptedVersion)}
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
      onReload={() => {
        if (draft.kind === "openable") dispatch({ type: "reload", copy: draft.copy });
      }}
      onRetry={() => {
        if (state.kind === "failed" && draft.kind === "openable")
          dispatch({ type: "retry", copy: draft.copy });
      }}
    />
  );
}

function DraftPanel({
  surface,
  threadRef,
  active,
}: {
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
        onReload={() => {}}
        onRetry={() => {}}
      />
    );
  return <LoadedDraft active={active} pull={pull} surface={surface} threadRef={threadRef} />;
}

/** Kept mounted across tab switches, so a draft and its in-flight opening remain one pane. */
export function DraftPanels({
  surfaces,
  activeSurfaceId,
  threadRef,
}: {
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
          surface={surface}
          threadRef={threadRef}
        />
      </div>
    ),
  );
}
