import type { AppAddress, PreviewSleep } from "@t3tools/client-runtime/data/projections/place";

import { CloudOffIcon, MoonIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PanelEmpty } from "~/components/sidePanel/PanelPageParts";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Spinner } from "~/components/ui/spinner";
import type { ChangePictureState } from "~/zerops/useProjectedHqPicture";

import type { previewWakeView } from "./mateBrowser.logic";
import { useAppPicture } from "./useAppPicture";
import { usePreviewWake } from "./usePreviewWake";

/** What the browser says of an asleep preview or Draft, by its wake (`previewWakeView`). */
export const WAKE_WORDS = {
  asleep: "Asleep",
  waking: "Waking…",
  wake: "Wake it",
  again: "Try again",
  picture: (mate: string | undefined) => `This is the picture ${mate ?? "its Mate"} took of it.`,
  sleeps: "It sleeps after an hour unused, and wakes when you ask.",
  opens: "It opens here once it runs.",
  late: (tab: string) => `${tab} hasn't woken yet.`,
} as const;

type WakeView = Exclude<ReturnType<typeof previewWakeView>, { readonly kind: "open" }>;

/**
 * An asleep preview or Draft its Mate wakes, where its page would load: the picture its Mate put in
 * the change's description where there is one, "Asleep", and one press, Wake it; the press of its own
 * address that opened it here wakes it, and showing it any other way wakes nothing
 * (`usePreviewWake`). Its page loads once its run says it runs. A refusal, or a wake that
 * has not woken it in its time, is said with Try again; Waking… counts how long it has taken.
 */
export function PreviewWake({
  address,
  appId,
}: {
  readonly address: AppAddress & { readonly sleep: PreviewSleep };
  readonly appId: string | undefined;
}) {
  const { view, wake } = usePreviewWake(appId, address);
  if (view.kind === "open") return null;
  const asleep = (picture: ChangePictureState | undefined) => (
    <AppAsleep
      mate={address.mate?.name}
      onWake={wake}
      picture={picture}
      tab={address.tab}
      view={view}
    />
  );
  return appId === undefined || address.change === undefined ? (
    asleep(undefined)
  ) : (
    <WithChangePicture change={{ appId, number: address.change.number }}>
      {asleep}
    </WithChangePicture>
  );
}

/** The change's picture (`useAppPicture`), handed to what draws it; none where it names none. */
export function WithChangePicture({
  change,
  children,
}: {
  readonly change: { readonly appId: string; readonly number: number };
  readonly children: (picture: ChangePictureState | undefined) => ReactNode;
}) {
  const picture = useAppPicture(change);
  // One HQ cannot read stands for none: the state is said on the quiet ground.
  return children(picture?.kind === "failed" ? undefined : picture);
}

/** A picture of the app where its page would stand: its room held while its bytes are read. */
function AppPicture({ picture }: { readonly picture: ChangePictureState }) {
  return (
    <PictureFrame
      className="block aspect-video w-full max-w-120"
      data-app-picture=""
      waiting={picture.kind === "reading"}
    >
      {picture.kind === "read" ? (
        <img alt="" className="size-full object-cover object-top" src={picture.src} />
      ) : null}
    </PictureFrame>
  );
}

/**
 * The asleep state as it is drawn: over the picture on the page's ground, else on the quiet
 * ground of a well; Wake it the one press, none where the person cannot send one.
 */
export function AppAsleep({
  view,
  picture,
  mate,
  tab,
  onWake,
}: {
  readonly view: WakeView;
  /** The change's picture; none for a version with no change, or one whose text names none. */
  readonly picture: ChangePictureState | undefined;
  readonly mate: string | undefined;
  readonly tab: string;
  readonly onWake: (() => void) | undefined;
}) {
  const waking = view.kind === "waking";
  // Waking, its spinner stands in the press's own room: nothing under the picture moves.
  const action = waking ? (
    <Button aria-label={WAKE_WORDS.waking} disabled size="sm" variant="primary">
      <Spinner aria-hidden="true" role="presentation" />
    </Button>
  ) : onWake === undefined ? undefined : (
    <Button
      data-app-wake=""
      onClick={onWake}
      size="sm"
      variant={view.kind === "asleep" ? "primary" : "secondary"}
    >
      {view.kind === "asleep" ? WAKE_WORDS.wake : WAKE_WORDS.again}
    </Button>
  );
  const line =
    view.kind === "waking" ? (
      <span className="tabular-nums" data-mate-wake-elapsed="">
        {view.elapsed === undefined ? WAKE_WORDS.opens : `${WAKE_WORDS.opens} · ${view.elapsed}`}
      </span>
    ) : view.kind === "refused" ? (
      view.reason
    ) : view.kind === "late" ? (
      WAKE_WORDS.late(tab)
    ) : picture === undefined ? (
      WAKE_WORDS.sleeps
    ) : (
      WAKE_WORDS.picture(mate)
    );
  const title = waking ? WAKE_WORDS.waking : WAKE_WORDS.asleep;
  return (
    <AppStill action={action} mark={<MoonIcon />} picture={picture} state={view.kind} title={title}>
      {line}
    </AppStill>
  );
}

/**
 * Where the browser shows why its page is not there (asleep, its Mate stopped): with a picture of the
 * app, the picture over the words on the page's own ground; without one, the place's mark on the
 * quiet ground of a well, as any empty page.
 */
export function AppStill({
  picture,
  mark,
  title,
  state,
  children,
  action,
}: {
  readonly picture: ChangePictureState | undefined;
  readonly mark: ReactNode;
  readonly title: ReactNode;
  readonly state: string;
  readonly children: ReactNode;
  readonly action?: ReactNode;
}) {
  if (picture === undefined)
    return (
      <PanelEmpty action={action} mark={mark} title={title}>
        {children}
      </PanelEmpty>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-mate-browser-state={state} role="status">
      <EmptyState
        // The press's room stands whether or not a press does: asleep, waking and stopped keep
        // the picture and the words where they are.
        action={<div className="flex h-8 items-center justify-center">{action}</div>}
        level={2}
        mark={<AppPicture picture={picture} />}
        size="section"
        title={title}
      >
        {children}
      </EmptyState>
    </div>
  );
}

/** What the browser says where nothing serves at the address shown, but what it knows. */
const CLOSED_WORDS = {
  picture: "This is the last picture of it.",
  again: "Its app opens here once it runs again.",
  first: "Its app opens here once it runs.",
} as const;

/**
 * An address of the version shown where nothing serves now (its Mate stopped, its part stopped):
 * why, in the browser's words, over the picture its Mate put in the change's description where
 * there is one.
 */
export function AppClosedView({
  message,
  ran,
  picture,
}: {
  /** Why, as the browser says it (`browserView`'s `closed-address`). */
  readonly message: string;
  /** Something ran there before (`closedAddressRan`): it opens once it runs again. */
  readonly ran: boolean;
  readonly picture: ChangePictureState | undefined;
}) {
  return (
    <AppStill
      mark={<CloudOffIcon />}
      picture={picture}
      state="closed-address"
      title={message.replace(/\.$/u, "")}
    >
      {picture !== undefined ? CLOSED_WORDS.picture : ran ? CLOSED_WORDS.again : CLOSED_WORDS.first}
    </AppStill>
  );
}
