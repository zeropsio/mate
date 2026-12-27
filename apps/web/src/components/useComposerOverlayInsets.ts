import { type Dispatch, type SetStateAction, useLayoutEffect } from "react";
import { flushSync } from "react-dom";

/**
 * The room under the conversation's end for what stands over it (`askRoomEnd`): the whole stack
 * over the composer (`asking`: a notice, an ask in the composer's top) past the composer's own
 * inset. The conversation's last card stands clear of the stack's real height.
 */
export function roomOverEnd(input: { readonly asking: number; readonly inset: number }): number {
  return input.asking > 0 ? Math.max(0, input.asking - input.inset) : 0;
}

/**
 * What the docked composer covers of its pane, its gap above included, written on the pane as
 * `--composer-room` for the wait that ends above it (`ConversationWait`). A composer that stands
 * mid-page covers no foot and writes none.
 */
export function useComposerRoom(dock: HTMLElement | null): void {
  useLayoutEffect(() => {
    const pane = dock?.parentElement;
    if (!dock || !pane) return;
    const write = () => {
      if (dock.dataset["chatComposerHero"] === "true") pane.style.removeProperty("--composer-room");
      else pane.style.setProperty("--composer-room", `${dock.offsetHeight}px`);
    };
    write();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(write);
    observer?.observe(dock);
    return () => {
      observer?.disconnect();
      pane.style.removeProperty("--composer-room");
    };
  }, [dock]);
}

/** The floating composer's measured height insets the conversation under it (`ConversationView`); a question it asks keeps the inset it had. */
export function useComposerOverlayInsets({
  composerOverlayElement,
  setComposerAskingHeight,
  setComposerAsks,
  setComposerElementHeight,
}: {
  composerOverlayElement: HTMLDivElement | null;
  setComposerAskingHeight: Dispatch<SetStateAction<number>>;
  /** Whether the composer's top holds the ask the Mate's turn stopped on. */
  setComposerAsks: Dispatch<SetStateAction<boolean>>;
  setComposerElementHeight: Dispatch<SetStateAction<number>>;
}) {
  useComposerRoom(composerOverlayElement);
  useLayoutEffect(() => {
    if (!composerOverlayElement) return;

    const updateHeight = () => {
      const overlay = composerOverlayElement.getBoundingClientRect();
      const nextHeight = Math.ceil(overlay.height);
      if (nextHeight <= 0) return;
      // The conversation thins out beside the floating composer over the composer's own height,
      // from its top edge down (`conversation-scroll-fade`): written where the list reads it,
      // with no render of its own.
      const shell = composerOverlayElement.querySelector<HTMLElement>(
        '[data-slot="composer-shell"]',
      );
      const card =
        shell === null || composerOverlayElement.dataset["chatComposerHero"] === "true"
          ? null
          : shell.getBoundingClientRect();
      const footing = composerOverlayElement.parentElement?.style;
      footing?.setProperty(
        "--composer-fade",
        `${card === null ? 0 : Math.max(0, Math.ceil(overlay.bottom - card.top))}px`,
      );
      // Under the card nothing shows: the fade ends where the card does.
      footing?.setProperty(
        "--composer-foot",
        `${card === null ? 0 : Math.max(0, Math.ceil(overlay.bottom - card.bottom))}px`,
      );
      // A question or an approval the agent asks stands over the conversation's end, the inset held
      // as it was: opening it pushed the conversation up 250 px in one frame and its answer pulled
      // it back down (Milo's stress run). What it covers more is room the person scrolls into.
      const asks = composerOverlayElement.querySelector("[data-chat-composer-asks]") !== null;
      setComposerAsks(asks);
      if (asks) {
        setComposerAskingHeight(nextHeight);
        return;
      }
      // What stands above the composer's own room (`data-over-conversation`: a notice, a lead's
      // plan, why Send waits) arrives after the conversation is read, so it takes the same seat:
      // over the conversation's end, the inset the composer's alone. It pushed the list by its own
      // height the moment it came, a beat after the conversation appeared. Measured as the room
      // it takes in the footer (a notice tucks under the composer, so its box says more).
      let over = 0;
      const composer = composerOverlayElement.querySelector("[data-footer-composer]");
      if (composer !== null && composerOverlayElement.dataset["chatComposerHero"] !== "true") {
        const padding = Number.parseFloat(getComputedStyle(composerOverlayElement).paddingTop);
        over = composer.getBoundingClientRect().top - overlay.top - (padding || 0);
        for (const part of composer.querySelectorAll("[data-over-conversation]"))
          over += part.getBoundingClientRect().height;
        over = over < 1 ? 0 : Math.round(over);
      }
      const inset = Math.max(1, nextHeight - over);
      setComposerAskingHeight(over > 0 ? nextHeight : 0);
      setComposerElementHeight((currentHeight) =>
        currentHeight === inset ? currentHeight : inset,
      );
    };

    updateHeight();
    if (typeof ResizeObserver === "undefined") return;

    // Drawn in the frame the stack moved: an ask growing out of the composer's top has the end
    // carried by its room in the same frame (`roomOverEnd`), not the frame after (47 px under it).
    const observer = new ResizeObserver(() => flushSync(updateHeight));
    observer.observe(composerOverlayElement);
    return () => observer.disconnect();
  }, [composerOverlayElement]);
}
