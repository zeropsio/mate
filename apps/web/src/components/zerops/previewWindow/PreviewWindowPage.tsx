import {
  changeLiveRelease,
  PHASE_WORDS,
  type AppAddress,
  type VersionsFrom,
} from "@t3tools/client-runtime/zerops";
import { ArrowUpRight, CheckIcon, ChevronLeft, CopyIcon, RotateCwIcon } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { MateMark } from "~/components/MateMark";
import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { useClaimWholeWindow } from "~/components/wholeWindow";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import type { WorkTab } from "~/rightPanelStore";
import { useChangeReviewPress } from "~/zerops/changeActs";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import type { PreviewRunRequest, PreviewWorkReference } from "~/zerops/previewWindowLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import { useOpenPutLive } from "~/zerops/putLive";
import { useAddEnvironment } from "~/zerops/useAddEnvironment";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useChangeReleaseStanding } from "~/zerops/useReleaseStanding";
import { useRunVersionSource } from "~/zerops/useRunVersion";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { runVersionStartSteps } from "../RunVersionDialog.logic";
import { ProcessSteps } from "../primitives";
import { useChangeReviewRead } from "../review/reviewReads";
import type { useApplicationPlaces } from "../system/useApplicationPlaces";
import { ChangeWorkBar, OfferedWorkBar } from "../work/WorkBar";
import { mergedBar, type MergedAction } from "../work/mergedTab.logic";
import { PLACE_COLOR } from "../work/phaseLook";
import { useMergedDelivery } from "../work/useMergedDelivery";
import type { WorkBarIntent, WorkBarPress } from "../work/workBar.logic";
import { formatWorkTime } from "../work/workTime";
import {
  previewWindowBackLabel,
  previewWindowView,
  workPreviewWindow,
  type PreviewWindowView,
  type WorkPreviewWindowView,
} from "./previewWindow.logic";
import { useWorkVersionRun } from "./useWorkVersionRun";

interface PreviewAddresses {
  readonly groupName: string | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly liveVersion?: string | undefined;
  readonly back?: PreviewBack | undefined;
}

interface PreviewBack {
  readonly sourceMateName?: string | undefined;
  readonly go: () => void;
}

type PreviewBar = Omit<ComponentProps<typeof ChangeWorkBar>, "edge" | "leading" | "tools">;

interface StageDelivery {
  readonly presses: ReadonlyArray<WorkBarPress<MergedAction>>;
  readonly onPress: (intent: WorkBarIntent<MergedAction>, from: HTMLElement) => void;
}

/** An address-only Stage link still offers the Merged tab's application actions. */
export function PreviewWindowPage({
  application,
  groupId,
  addresses,
  read,
  from,
  at,
  liveVersion,
  back,
}: Omit<PreviewAddresses, "groupName"> & {
  readonly application: ReturnType<typeof useApplicationPlaces>;
  readonly groupId: string;
  readonly from: VersionsFrom;
  readonly at?: string | undefined;
}) {
  const { groupName } = application;
  const view = previewWindowView(addresses, at, read, from);
  const address = view.kind === "target" ? view.target : undefined;
  const phase = address?.kind === "running" ? "preview" : address?.place;
  const delivery = useMergedDelivery(groupId, application);
  const putLive = useOpenPutLive();
  const addEnvironment = useAddEnvironment();
  const stageDelivery: StageDelivery | undefined =
    phase === "stage"
      ? {
          presses: mergedBar(delivery).presses,
          onPress: (intent, from) => {
            if (intent.kind !== "press") return;
            switch (intent.action) {
              case "release":
                delivery.release?.onReview(from);
                break;
              case "put-live":
                putLive(groupId);
                break;
              case "add-stage":
                addEnvironment(groupId, "stage");
                break;
            }
          },
        }
      : undefined;
  const title =
    address?.place === "stage"
      ? "Stage"
      : address?.place === "production"
        ? (liveVersion ?? PHASE_WORDS.production)
        : address?.tab;
  return (
    <PreviewWindowFrame
      addressFrom={from}
      back={back}
      groupName={groupName}
      phase={phase}
      stageDelivery={stageDelivery}
      title={title}
      view={view}
    />
  );
}

interface WorkPageProps extends PreviewAddresses {
  readonly groupId: string;
  readonly at?: string | undefined;
  readonly work: PreviewWorkReference;
  readonly initialRequest?: PreviewRunRequest | undefined;
  readonly workMateName: (projectId: string) => string | undefined;
}

export function WorkPreviewWindowPage(props: WorkPageProps) {
  const { groupId, work, groupName, back } = props;
  const { read, readAgain, releases } = useChangeReviewRead({
    appId: groupId,
    repo: work.repository,
    number: work.number,
  });
  const operation = useChangeReviewPress(read, readAgain);
  if (read.kind === "read") {
    return (
      <AdmittedWorkPreview
        {...props}
        change={read.detail.change}
        operation={operation}
        releases={releases}
      />
    );
  }
  return (
    <PreviewWindowFrame
      back={back}
      groupName={groupName}
      number={work.number}
      title={work.repository}
      view={read.kind === "reading" ? { kind: "opening" } : { kind: "unavailable" }}
      issue={
        read.kind === "reading"
          ? undefined
          : read.kind === "gone"
            ? "This work is no longer available."
            : read.reason
      }
      onReadAgain={read.kind === "unavailable" ? readAgain : undefined}
    />
  );
}

function AdmittedWorkPreview({
  groupId,
  groupName,
  addresses,
  at,
  read,
  liveVersion,
  back,
  work,
  workMateName,
  change,
  operation,
  releases,
  initialRequest,
}: WorkPageProps & {
  readonly change: PreviewBar["change"];
  readonly operation: ReturnType<typeof useChangeReviewPress>;
  readonly releases: Parameters<typeof changeLiveRelease>[1];
}) {
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const mateName = workMateName(change.mateProjectId) ?? "Its Mate";
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const placement = useChangePlacement(groupId, change.mateProjectId);
  const releaseOf = useChangeReleaseStanding(groupId);
  const liveTag = changeLiveRelease(change, releases, placement.environments)?.tag;
  const release = liveTag === undefined ? releaseOf(work) : "live";
  const source = useRunVersionSource(change.mateProjectId);
  const run = useWorkVersionRun(change, source, userId, initialRequest);
  const preview = workPreviewWindow(addresses, read, change, release, run.version, liveVersion, at);
  return (
    <PreviewWindowFrame
      {...preview}
      back={back}
      groupName={groupName}
      title={preview.phase === "production" ? groupName : preview.title}
      bar={{
        blocked: operation.blocked,
        change,
        liveTag,
        placement,
        reader: { mateName, userId, person, clock: formatWorkTime },
        release,
        request: operation.request,
        onPress: (intent) => {
          if (intent.kind === "retry") void operation.retry?.();
          else void operation.press(intent.action);
        },
      }}
      issue={operation.request === undefined ? operation.reason : undefined}
      onReadAgain={operation.reread}
      onStart={run.start}
      onStop={run.stop}
      stopping={run.stopping}
    />
  );
}

export function PreviewWindowFrame({
  addressFrom,
  groupName,
  title,
  number,
  phase,
  view,
  back,
  bar,
  stageDelivery,
  issue,
  onReadAgain,
  onStart,
  onStop,
  stopping = false,
}: {
  readonly addressFrom?: VersionsFrom | undefined;
  readonly groupName?: string | undefined;
  readonly title?: string | undefined;
  readonly number?: number | undefined;
  readonly phase?: WorkTab | undefined;
  readonly view: PreviewWindowView | WorkPreviewWindowView;
  readonly back?: PreviewBack | undefined;
  readonly bar?: PreviewBar | undefined;
  readonly stageDelivery?: StageDelivery | undefined;
  readonly issue?: string | undefined;
  readonly onReadAgain?: (() => void) | undefined;
  readonly onStart?: (() => void) | undefined;
  readonly onStop?: ((runId: string) => void) | undefined;
  readonly stopping?: boolean | undefined;
}) {
  useClaimWholeWindow();
  const address = view.kind === "target" || view.kind === "running" ? view.target : undefined;
  const [revision, setRevision] = useState(0);
  const frame = address === undefined ? undefined : previewFrameNavigation(address, revision);
  const addressState =
    address?.place === "stage"
      ? [address.line[1], address.line[2]?.replace(/^merged /u, "")].filter(Boolean).join(" · ")
      : (address?.line.join(" · ") ?? "");
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "link" });
  const leading = (
    <div className="flex min-w-0 items-center gap-2">
      {back === undefined ? (
        <MateMark className="size-4 shrink-0" />
      ) : (
        <Button className="shrink-0" onClick={back.go} size="sm" variant="ghost-muted">
          <ChevronLeft aria-hidden="true" />
          {previewWindowBackLabel(
            back.sourceMateName,
            bar?.reader.mateName,
            groupName,
            addressFrom,
          )}
        </Button>
      )}
      {phase === undefined ? null : (
        <Text className="inline-flex shrink-0 items-center gap-1.5" variant="meta">
          <Dot size="sm" style={{ color: PLACE_COLOR[phase] }} tone="current" />
          {bar !== undefined && (phase === "stage" || phase === "production")
            ? undefined
            : PHASE_WORDS[phase]}
        </Text>
      )}
      <Text title={title ?? groupName} truncate variant="label">
        {title ?? groupName}
      </Text>
      {number === undefined ? null : (
        <Text className="shrink-0" variant="meta">
          #{number}
        </Text>
      )}
    </div>
  );
  const stop = view.kind === "running" ? view.stop : undefined;
  const tools = (
    <>
      {stop === undefined ? null : (
        <Button disabled={stopping} onClick={() => onStop?.(stop)} size="sm" variant="secondary">
          Stop
        </Button>
      )}
      <Button
        aria-label="Reload"
        disabled={address === undefined}
        onClick={() => setRevision((value) => value + 1)}
        size="icon-sm"
        title="Reload"
        variant="ghost"
      >
        <RotateCwIcon />
      </Button>
      <Button
        aria-label={isCopied ? "Link copied" : "Copy link"}
        disabled={address === undefined}
        onClick={() => {
          if (address !== undefined) copyToClipboard(address.url, undefined);
        }}
        size="icon-sm"
        title="Copy link"
        variant="ghost"
      >
        {isCopied ? <CheckIcon /> : <CopyIcon />}
      </Button>
      <Button
        aria-disabled={address === undefined || undefined}
        aria-label="Open without the bar"
        render={<a href={address?.url} rel="noreferrer" target="_blank" />}
        size="icon-sm"
        title="Open without the bar"
        variant="ghost"
      >
        <ArrowUpRight />
      </Button>
    </>
  );
  return (
    <main
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      aria-label="Preview window"
    >
      {bar === undefined ? (
        <OfferedWorkBar
          edge="bottom"
          leading={leading}
          tools={tools}
          onPress={stageDelivery?.onPress ?? (() => {})}
          presses={stageDelivery?.presses ?? []}
          state={addressState}
          tone="quiet"
        />
      ) : (
        <ChangeWorkBar {...bar} edge="bottom" leading={leading} tools={tools} />
      )}
      {issue === undefined && onReadAgain === undefined ? null : (
        <div className="flex items-center gap-2 px-3 py-1">
          {issue === undefined ? null : (
            <Text role="status" variant="error">
              {issue}
            </Text>
          )}
          {onReadAgain === undefined ? null : (
            <InlineButton onClick={onReadAgain}>Read again</InlineButton>
          )}
        </div>
      )}
      {frame !== undefined ? (
        <iframe
          className="min-h-0 w-full flex-1 border-0"
          key={frame.key}
          referrerPolicy="no-referrer"
          sandbox={`${previewFrameSandbox(frame.src)} allow-modals allow-storage-access-by-user-activation`}
          src={frame.src}
          title={title ?? address?.tab}
        />
      ) : (
        <PreviewWindowStatus
          groupName={groupName}
          onStart={onStart}
          onStop={onStop}
          stopping={stopping}
          title={title}
          view={view}
        />
      )}
    </main>
  );
}

function PreviewWindowStatus({
  view,
  title,
  groupName,
  onStart,
  onStop,
  stopping,
}: Pick<
  ComponentProps<typeof PreviewWindowFrame>,
  "view" | "title" | "groupName" | "onStart" | "onStop" | "stopping"
>) {
  switch (view.kind) {
    case "target":
    case "running":
      return null;
    case "starting": {
      const { phase, stop, notice } = view;
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto p-6">
          <div className="flex w-full max-w-sm flex-col gap-3">
            <Text variant="heading">Starting this version</Text>
            <ProcessSteps aria-label="Version start steps" steps={runVersionStartSteps(phase)} />
            {notice === undefined ? null : (
              <Text role="status" variant="meta">
                {notice}
              </Text>
            )}
            <Button
              className="self-end"
              disabled={stop === undefined || stopping}
              onClick={stop === undefined ? undefined : () => onStop?.(stop)}
              size="sm"
              variant="secondary"
            >
              Stop
            </Button>
          </div>
        </div>
      );
    }
    case "did-not-start":
      return (
        <Failure
          action={view.start ? <Button onClick={onStart}>Start</Button> : undefined}
          cause="Did not start"
          size="page"
        >
          {view.reason}
        </Failure>
      );
    default: {
      const message = {
        opening: "Opening the draft…",
        stopped: `${title} is stopped.`,
        reading: "Reading the application's addresses…",
        "unknown-host": `This address isn't listed for ${groupName ?? "this application"}.`,
        empty: `Nothing of ${groupName ?? "this application"} runs at an address yet.`,
        unavailable: "This application isn't available.",
        "closed-address": view.kind === "closed-address" ? view.message : "",
      }[view.kind];
      return (
        <EmptyState
          action={
            view.kind === "stopped" && view.start ? (
              <Button onClick={onStart}>Start</Button>
            ) : undefined
          }
          data-preview-window-state={view.kind}
          role="status"
          size="page"
        >
          {message}
        </EmptyState>
      );
    }
  }
}
