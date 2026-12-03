import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { type AppAddress, type VersionsFrom } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ComponentProps } from "react";

import { useClaimWholeWindow } from "~/components/wholeWindow";
import { useChangeReviewPress } from "~/zerops/changeActs";
import type { PreviewRunRequest, PreviewWorkReference } from "~/zerops/previewWindowLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { useWorkChange } from "~/zerops/useAppWork";
import { useRunVersionSource } from "~/zerops/useRunVersion";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import type { PreviewWorkBar } from "../preview/PreviewBar";
import { PreviewFrame } from "../preview/PreviewFrame";
import { previewAddressDetails } from "../preview/preview.logic";
import { useChangeReviewRead } from "../review/reviewReads";
import { useWorkRecovery } from "../work/useWorkRecovery";
import { formatWorkTime } from "../work/workTime";
import {
  previewWindowBackLabel,
  previewWindowView,
  previewWindowWork,
  workPreviewWindow,
  type PreviewWindowBackTarget,
} from "./previewWindow.logic";
import { useWorkVersionRun } from "./useWorkVersionRun";

type FullFrame = Extract<ComponentProps<typeof PreviewFrame>, { size: "full" }>;
type PreviewBarProps = Pick<FullFrame, "addresses" | "groupName" | "mateOf" | "onPlace" | "width">;

export type PreviewWindowBack = PreviewWindowBackTarget & {
  readonly go: () => void;
};

interface PreviewProps extends PreviewBarProps {
  readonly groupId: string;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
  readonly at?: string | undefined;
  readonly work?: PreviewWorkReference | undefined;
  readonly initialRequest?: PreviewRunRequest | undefined;
  readonly back: PreviewWindowBack;
  readonly workMateName?: ((projectId: string) => string | undefined) | undefined;
}

function frameBack({ back, from, groupName }: PreviewProps, mateName?: string): FullFrame["back"] {
  return {
    go: back.go,
    label: previewWindowBackLabel(back, from, groupName, mateName),
  };
}

export function PreviewWindowPage(props: PreviewProps) {
  useClaimWholeWindow();
  const { addresses, at, read, from, work, groupId, groupName, mateOf, onPlace, width } = props;
  const view = previewWindowView(addresses, at, read, from);
  const selection = previewWindowWork(view, at, work);
  if (selection !== undefined) {
    return (
      <WorkPreview
        {...props}
        address={selection.address}
        key={JSON.stringify([groupId, selection.work.repository, selection.work.number])}
        work={selection.work}
      />
    );
  }
  return (
    <PreviewFrame
      addresses={addresses}
      back={frameBack(props)}
      groupName={groupName}
      mateOf={mateOf}
      onPlace={onPlace}
      size="full"
      view={view}
      width={width}
    />
  );
}

interface WorkPageProps extends PreviewProps {
  readonly work: PreviewWorkReference;
  readonly address: AppAddress | undefined;
}

function WorkPreview(props: WorkPageProps) {
  const { address, addresses, groupId, groupName, mateOf, onPlace, width, work } = props;
  const version = address?.change?.preview;
  const selectedVersion = version?.kind === "version" ? version.number : undefined;
  const { read, readAgain } = useChangeReviewRead(
    { appId: groupId, repo: work.repository, number: work.number },
    selectedVersion,
  );
  const operation = useChangeReviewPress(read, readAgain, groupId);
  const row = useWorkChange(groupId, { repo: work.repository, number: work.number });
  if (read.kind === "read") {
    return (
      <AdmittedWorkPreview
        {...props}
        change={row === undefined ? read.detail.change : { ...read.detail.change, work: row }}
        operation={operation}
        row={row}
        selectedVersion={selectedVersion}
      />
    );
  }
  return (
    <PreviewFrame
      addresses={addresses}
      back={frameBack(props, address?.mate?.name)}
      groupName={groupName}
      issue={
        read.kind === "reading"
          ? undefined
          : read.kind === "gone"
            ? "This work is no longer available."
            : read.reason
      }
      mateOf={mateOf}
      onPlace={onPlace}
      onReadAgain={read.kind === "unavailable" ? readAgain : undefined}
      size="full"
      view={
        address !== undefined
          ? { kind: "target", target: address }
          : { kind: read.kind === "reading" ? "opening" : "unavailable" }
      }
      width={width}
      work={{
        title:
          (address === undefined ? undefined : previewAddressDetails(address).title) ??
          work.repository,
        number: work.number,
      }}
    />
  );
}

function AdmittedWorkPreview(
  props: WorkPageProps & {
    readonly change: PreviewWorkBar["change"];
    readonly operation: ReturnType<typeof useChangeReviewPress>;
    readonly row: AppWorkRow | undefined;
    readonly selectedVersion: number | undefined;
  },
) {
  const {
    address,
    addresses,
    change,
    groupId,
    groupName,
    initialRequest,
    mateOf,
    onPlace,
    operation,
    read,
    row,
    selectedVersion,
    width,
    workMateName,
  } = props;
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const mateName = workMateName?.(change.mateProjectId) ?? "Its Mate";
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const placement = useChangePlacement(groupId, change.mateProjectId);
  const source = useRunVersionSource(change.mateProjectId);
  const look = changeReviewLook(change, selectedVersion);
  const recover = useWorkRecovery(
    change.mateGone
      ? undefined
      : {
          projectId: change.mateProjectId,
          title: look.title,
          threadId: row?.conversationId,
          environmentId: row?.conversationEnvironmentId ?? source.environmentId,
          change,
        },
  );
  const run = useWorkVersionRun(change, source, userId, initialRequest);
  const preview =
    address === undefined
      ? workPreviewWindow(addresses, read, change, run.version)
      : {
          view: { kind: "target" as const, target: address },
          work: { title: look.title, number: change.number },
        };
  const work =
    preview.work ??
    (row?.failed[0] === "stage" ? { title: look.title, number: change.number } : undefined);
  return (
    <PreviewFrame
      addresses={addresses}
      back={frameBack(props, mateName)}
      groupName={groupName}
      issue={work !== undefined && operation.request === undefined ? operation.reason : undefined}
      mateOf={mateOf}
      onPlace={onPlace}
      onReadAgain={work === undefined ? undefined : operation.reread}
      onStart={run.start}
      onStop={run.stop}
      size="full"
      stopping={run.stopping}
      view={preview.view}
      width={width}
      work={
        work === undefined
          ? undefined
          : {
              ...work,
              bar: {
                blocked: operation.blocked,
                change,
                placement,
                reader: { mateName, userId, person, clock: formatWorkTime },
                request: operation.request,
                row,
                selectedVersion,
                onRecover: recover,
                onPress: (intent) => {
                  if (intent.kind === "retry") void operation.retry?.();
                  else void operation.press(intent.action);
                },
              },
            }
      }
    />
  );
}
