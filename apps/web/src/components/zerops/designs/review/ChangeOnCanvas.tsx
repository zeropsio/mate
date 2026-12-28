/**
 * The way from a change to its pages on the canvas (`ReviewCanvas`). Whoever draws the change's
 * card stands it in `ChangeOnCanvas` with what the card already knows, and the card's row of tiles
 * offers the one press beside them (`OnCanvasPress`). The canvas itself stands once, where the
 * conversation's view stands it (`ChangeCanvasHost`) with the application's addresses it already
 * reads; it takes the window over the conversation. Where no host stands (a change's page outside a
 * conversation), or the change runs no page a person opens, no press is offered: never a dead one.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";
import {
  createContext,
  Suspense,
  use,
  useEffect,
  useMemo,
  type ComponentType,
  type ReactNode,
} from "react";
import { create } from "zustand";

import { DesignIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { Dialog, DialogPopup } from "~/components/ui/dialog";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import type { ReviewCanvasProps } from "./ReviewCanvas";
import { reviewPages, reviewsOnCanvas } from "./reviewPages.logic";

/** A change as its card hands it to the canvas. */
export interface ChangeForCanvas {
  readonly appId: string;
  readonly number: number;
  readonly title: string;
  /** The change's Mate: who is asked, and whose merged app is "now". */
  readonly mateProjectId: string | undefined;
  readonly mate: string | undefined;
  /** What the change's card shows of where it runs (`changeCardLinks`). */
  readonly links: ChangeCardLinks | undefined;
  /** Sends the notes' one message about the change; none where its card offers no presses. */
  readonly onAsk?: ((message: string) => void) | undefined;
}

interface CanvasStandState {
  /** How many hosts stand now: with none, no card offers the press. */
  readonly hosts: number;
  readonly shown: ChangeForCanvas | null;
  readonly show: (change: ChangeForCanvas) => void;
  readonly close: () => void;
  readonly host: () => () => void;
}

const useCanvasStand = create<CanvasStandState>()((set) => ({
  hosts: 0,
  shown: null,
  show: (shown) => set({ shown }),
  close: () => set({ shown: null }),
  host: () => {
    set((state) => ({ hosts: state.hosts + 1 }));
    return () =>
      set((state) => ({
        hosts: state.hosts - 1,
        shown: state.hosts === 1 ? null : state.shown,
      }));
  },
}));

const OnCanvasContext = createContext<(() => void) | undefined>(undefined);

/** Round a change's card: its tiles' row offers the change's pages on the canvas. */
export function ChangeOnCanvas({
  children,
  ...change
}: ChangeForCanvas & { readonly children: ReactNode }) {
  const hosted = useCanvasStand((state) => state.hosts > 0);
  const offered = hosted && reviewsOnCanvas(change.links);
  const press = offered ? () => useCanvasStand.getState().show(change) : undefined;
  return <OnCanvasContext value={press}>{children}</OnCanvasContext>;
}

/**
 * Where the canvas stands: once per conversation view, which gives the application's addresses
 * (every Mate's and place's) and the canvas itself, loaded when first opened.
 */
export function ChangeCanvasHost(props: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly canvas: ComponentType<ReviewCanvasProps>;
}) {
  useEffect(() => useCanvasStand.getState().host(), []);
  const shown = useCanvasStand((state) => state.shown);
  const close = useCanvasStand((state) => state.close);
  const { addresses } = props;
  const pages = useMemo(
    () =>
      shown === null
        ? []
        : reviewPages({
            links: shown.links,
            number: shown.number,
            addresses,
            mateProjectId: shown.mateProjectId,
          }),
    [addresses, shown],
  );
  if (shown === null) return null;
  const { onAsk } = shown;
  const Canvas = props.canvas;
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) close();
      }}
      open
    >
      <DialogPopup
        aria-label={`#${String(shown.number)} on the canvas`}
        bottomStickOnMobile={false}
        placement="window"
        showCloseButton={false}
      >
        <Suspense fallback={null}>
          <Canvas
            appId={shown.appId}
            mate={onAsk === undefined ? undefined : shown.mate}
            mateProjectId={shown.mateProjectId}
            number={shown.number}
            onAsk={
              onAsk === undefined
                ? undefined
                : (message) => {
                    onAsk(message);
                    close();
                  }
            }
            onBack={close}
            pages={pages}
            title={shown.title}
          />
        </Suspense>
      </DialogPopup>
    </Dialog>
  );
}

export const ON_CANVAS_WORD = "On the canvas";

/** Stands the change's pages on the canvas; nothing where no canvas can stand or nothing runs. */
export const useOnCanvas = (): (() => void) | undefined => use(OnCanvasContext);

/** The press beside a change's tiles; nothing where `useOnCanvas` offers nothing. */
export function OnCanvasPress() {
  const onCanvas = useOnCanvas();
  if (onCanvas === undefined) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button aria-label={ON_CANVAS_WORD} onClick={onCanvas} size="icon-xs" variant="ghost" />
        }
      >
        <DesignIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup>{ON_CANVAS_WORD}</TooltipPopup>
    </Tooltip>
  );
}
