import type { OperationProgress } from "@t3tools/client-runtime/data";
import {
  addressAt,
  addressAtUrl,
  firstAddress,
  homeOf,
  isVersionRun,
  offered,
  runVersionOffer,
  workState,
  type AppAddress,
  type ReleaseStanding,
  type RunPhase,
  type RunVersionOffer,
  type VersionsFrom,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ZeropsVersionRun } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { PreviewRunRequest, PreviewWorkReference } from "~/zerops/previewWindowLocation";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { WORK_TAB_OF_HOME } from "~/zerops/workPhase";
import { lookTarget } from "../preview/preview.logic";
import { reviewRunTarget } from "../review/ZeropsChangeReview.logic";
import { workOpenOffer } from "../work/work.logic";

export type PreviewWindowView =
  | { readonly kind: "target"; readonly target: AppAddress }
  | { readonly kind: "closed-address"; readonly message: string }
  | { readonly kind: "reading" | "unknown-host" | "empty" | "unavailable" };

export type PreviewWindowBackTarget =
  | { readonly kind: "origin"; readonly sourceMateName?: string | undefined }
  | { readonly kind: "project" };

export function previewWindowBackLabel(
  target: PreviewWindowBackTarget,
  from: VersionsFrom,
  groupName: string | undefined,
  workMateName?: string,
): string {
  if (target.kind === "project") return groupName ?? "Back";
  const addressLabel = from.kind === "conversation" ? "Conversation" : groupName;
  return target.sourceMateName ?? workMateName ?? addressLabel ?? "Back";
}

function closedAddressMessage(address: AppAddress): string {
  if (address.answers === "stopped") return `${address.tab} is stopped.`;
  if (address.kind === "preview" && address.mate !== undefined) {
    const detail = address.line.slice(1).join(" · ");
    const subject = `Nothing runs on ${address.mate.name}'s Preview yet`;
    return detail === "" ? `${subject}.` : `${subject}: ${detail}.`;
  }
  return `Nothing runs at ${address.host} yet.`;
}

function previewAddressAt(
  addresses: ReadonlyArray<AppAddress>,
  at: string,
): AppAddress | undefined {
  const link = addressAtUrl(addresses, at);
  return link === undefined ? addressAt(addresses, at) : { ...link, url: at };
}

export function previewWindowView(
  addresses: ReadonlyArray<AppAddress>,
  at: string | undefined,
  read: AppAddressesRead,
  from: VersionsFrom,
): PreviewWindowView {
  if (read === "unavailable") return { kind: "unavailable" };
  const explicit = at === undefined ? undefined : previewAddressAt(addresses, at);
  if (explicit !== undefined)
    return offered(explicit)
      ? { kind: "target", target: explicit }
      : { kind: "closed-address", message: closedAddressMessage(explicit) };
  const target = at === undefined ? firstAddress(addresses, from) : undefined;
  if (target !== undefined) return { kind: "target", target };
  if (read === "reading") return { kind: "reading" };
  return { kind: at === undefined ? "empty" : "unknown-host" };
}

/** An explicit copy owns its contents while it serves. If it leaves the ladder,
 * a link naming its work can still follow that work to its next place. */
export function previewWindowWork(
  view: PreviewWindowView,
  at: string | undefined,
  work: PreviewWorkReference | undefined,
): { readonly work: PreviewWorkReference; readonly address?: AppAddress } | undefined {
  const address = view.kind === "target" ? view.target : undefined;
  const atWork = address === undefined ? undefined : lookTarget(address).work;
  if (
    work !== undefined &&
    (at === undefined ||
      view.kind === "reading" ||
      view.kind === "unknown-host" ||
      (atWork !== undefined &&
        (atWork.repository !== work.repository || atWork.number !== work.number)))
  )
    return { work };
  return address !== undefined && atWork !== undefined ? { work: atWork, address } : undefined;
}

type VersionLaunch =
  | { readonly kind: "waiting"; readonly notice?: string | undefined }
  | { readonly kind: "failed"; readonly reason: string };

function versionLaunch(progress: OperationProgress | undefined): VersionLaunch | undefined {
  switch (progress?.stage) {
    case "submitting":
    case "accepted":
    case "reflected":
      return { kind: "waiting" };
    case "uncertain":
      return { kind: "waiting", notice: "Waiting for the Mate to report the run." };
    case "unresolved":
      return { kind: "waiting", notice: progress.reason ?? "The Mate has not reported the run." };
    case "refused":
    case "unsent":
      return { kind: "failed", reason: progress.reason ?? "The start did not reach the Mate." };
    default:
      return undefined;
  }
}

export interface WorkVersionRun {
  readonly target?: ReturnType<typeof reviewRunTarget>;
  readonly run?: ZeropsVersionRun | undefined;
  readonly offer?: RunVersionOffer | null | undefined;
  readonly launch?: VersionLaunch | undefined;
}

/** Match the accepted tree on its own Mate. Only a serving colleague's run can supply a copy. */
export function workVersionRun(
  change: HqChange,
  runs: ReadonlyArray<ZeropsVersionRun> | undefined,
  supported: boolean,
  viewerId: string | undefined,
  request?: PreviewRunRequest & { readonly progress: OperationProgress },
): WorkVersionRun {
  const { version } = changeReviewLook(change, undefined);
  const target = reviewRunTarget(change, version);
  if (target === undefined) return {};
  const matching = runs?.filter((run) => isVersionRun(run, target)) ?? [];
  const current =
    request?.version === target.version && request.builtTree === target.builtTree
      ? request
      : undefined;
  const requested = matching.find((run) => run.origin === current?.id);
  const launch = requested === undefined ? versionLaunch(current?.progress) : undefined;
  const active = matching.find(
    (run) => run.person === viewerId && (run.state === "starting" || run.state === "running"),
  );
  const run =
    requested ??
    (launch?.kind === "waiting"
      ? undefined
      : (active ??
        matching.find((run) => run.state === "running") ??
        matching.find((run) => run.person === viewerId)));
  const offer = runVersionOffer({
    accepted: true,
    builtTree: target.builtTree,
    run,
    supported: supported && runs !== undefined,
    version,
    viewerId,
  });
  return { target, run, offer, launch };
}

export type WorkPreviewWindowView =
  | { readonly kind: "running"; readonly target: AppAddress; readonly stop?: string | undefined }
  | { readonly kind: "opening" }
  | {
      readonly kind: "starting";
      readonly phase?: RunPhase | undefined;
      readonly stop?: string | undefined;
      readonly notice?: string | undefined;
    }
  | { readonly kind: "stopped"; readonly start: boolean }
  | { readonly kind: "did-not-start"; readonly reason: string; readonly start: boolean };

export interface WorkPreviewWindow {
  readonly work: { readonly title: string; readonly number: number } | undefined;
  readonly view: WorkPreviewWindowView | PreviewWindowView;
}

export function workPreviewWindow(
  addresses: ReadonlyArray<AppAddress>,
  read: AppAddressesRead,
  change: HqChange,
  release: ReleaseStanding | undefined,
  versionRun: WorkVersionRun,
): WorkPreviewWindow {
  const phase =
    WORK_TAB_OF_HOME[homeOf(workState({ kind: "change", change, task: null }, release))];
  if (phase === "stage" || phase === "production") {
    const target =
      read === "unavailable"
        ? undefined
        : addresses.find((address) => address.place === phase && offered(address));
    return {
      work: undefined,
      view:
        target === undefined
          ? { kind: read === "ready" ? "empty" : read }
          : { kind: "running", target },
    };
  }
  const look = changeReviewLook(change, undefined);
  const view = workPreviewCopy(addresses, read, change, look, versionRun);
  return { work: { title: look.title, number: change.number }, view };
}

/** The copy of the displayed Draft or accepted version, with the run's current state. */
export function workPreviewCopy(
  addresses: ReadonlyArray<AppAddress>,
  read: AppAddressesRead,
  change: HqChange,
  look: ReturnType<typeof changeReviewLook>,
  { run, offer, launch }: WorkVersionRun,
): WorkPreviewWindow["view"] {
  if (read === "unavailable") return { kind: "unavailable" };
  const open = workOpenOffer(addresses, change, look, offer);
  const stop = offer?.kind === "active" ? (offer.stop ?? undefined) : undefined;
  if (open.kind === "open") {
    return {
      kind: "running",
      target: open.address,
      stop: open.address.kind === "running" ? stop : undefined,
    };
  }
  if (look.draft) return { kind: "opening" };
  if (launch?.kind === "waiting") return { kind: "starting", notice: launch.notice };
  if (run?.state === "starting") return { kind: "starting", phase: run.phase, stop };
  const start = open.kind === "start-and-open";
  if (launch?.kind === "failed" || run?.state === "failed")
    return {
      kind: "did-not-start",
      reason: launch?.reason ?? run?.reason ?? "The version did not start.",
      start,
    };
  if (start || run?.state === "stopped") return { kind: "stopped", start };
  return { kind: read === "ready" ? "empty" : read };
}
