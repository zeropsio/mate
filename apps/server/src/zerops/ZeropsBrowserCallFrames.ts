/**
 * Which `zerops_browser` call's card an image belongs to, from explicit identity only: a live
 * daemon frame while zcp names the call that holds the shared browser
 * (`/run/zcp-browser/default.call`, zcp `docs/spec-mate.md` §5.6 "Whose call it is", C-16) and that
 * call runs here, then that call's own result. The browser is shared and calls queue, so a frame
 * is never given to a call merely because it is running.
 *
 * zcp and the provider name a call by the provider's ids (its thread, its native call id); a card
 * is the record's item, in its conversation. The engine translates one into the other
 * (`MateEngine.itemOfCall`); the relay hands the card in, and from then on the call's live frames
 * and its result carry the card's identity.
 */
import type { SpiEvent, ZeropsBrowserCallResult, ZeropsBrowserFrame } from "@t3tools/contracts";

/** A card a call's images go to: the record's item and its conversation. */
export interface BrowserCallCard {
  readonly threadId: string;
  readonly callId: string;
}

/** A browser call that runs: the provider thread it runs on, and its card once known. */
export interface RunningBrowserCall {
  readonly providerThread: string;
  readonly card?: BrowserCallCard;
}

interface Running {
  readonly providerThread: string;
  readonly turnId: string;
  card?: BrowserCallCard;
  /** The revision its card's last image carried. */
  revision: number;
}

export function makeBrowserCallFrames() {
  /** The browser calls started and not yet completed, by the provider's call id. */
  const running = new Map<string, Running>();
  /** Calls whose end was seen, by provider thread and call id: an end said again is not. */
  const completed = new Map<string, { readonly providerThread: string; readonly turnId: string }>();
  return {
    /** The running call zcp names as holding the browser, with its card once known. */
    holding(holder: string | undefined): RunningBrowserCall | undefined {
      return holder === undefined ? undefined : running.get(holder);
    },
    ingest(event: SpiEvent): ZeropsBrowserCallResult | undefined {
      if (
        event.type === "turn.completed" ||
        event.type === "turn.aborted" ||
        event.type === "session.exited"
      ) {
        if (event.type === "session.exited" || event.turnId !== undefined) {
          const ended = (call: { readonly providerThread: string; readonly turnId: string }) =>
            call.providerThread === String(event.threadId) &&
            (event.type === "session.exited" || call.turnId === String(event.turnId));
          // Only ordering and dedup end here: clients keep the images they were given.
          for (const [callId, call] of running) if (ended(call)) running.delete(callId);
          for (const [key, call] of completed) if (ended(call)) completed.delete(key);
        }
        return;
      }
      if (
        (event.type !== "item.started" &&
          event.type !== "item.updated" &&
          event.type !== "item.completed") ||
        event.toolCall?.name !== "zerops_browser" ||
        event.itemId === undefined ||
        event.turnId === undefined
      )
        return;
      const callId = String(event.itemId);
      const providerThread = String(event.threadId);
      const turnId = String(event.turnId);
      const key = JSON.stringify([providerThread, callId]);
      if (completed.has(key)) return;
      const call = running.get(callId);
      if (event.type !== "item.completed") {
        if (call === undefined) running.set(callId, { providerThread, turnId, revision: 0 });
        return;
      }
      running.delete(callId);
      completed.set(key, { providerThread, turnId });
      // A card that never had a live frame keeps the picture its record gives it.
      if (call?.card === undefined) return;
      const card = call.card;
      const revision = call.revision + 1;
      const result = event.toolCall.result;
      // Omitted/dropped images never prove a viewport absence, even when the call was observed:
      // the card keeps the live frame it last showed.
      const images = result?.images;
      if (
        images === undefined ||
        result?.imagesDropped === true ||
        event.payload.unreturned === true
      )
        return { type: "call-result", ...card, revision, completeness: "partial" };
      const image = images.at(-1);
      const frame: ZeropsBrowserFrame | null =
        image === undefined
          ? null
          : {
              type: "frame",
              ...card,
              revision,
              completeness: "complete",
              data: image.data,
              mimeType: image.mimeType,
              width: image.width ?? 0,
              height: image.height ?? 0,
            };
      return { type: "call-result", ...card, revision, completeness: "complete", frame };
    },
    /**
     * A live daemon frame on `card`, the card of the call zcp names as holding the browser, while
     * that call runs; as it came, on no card, otherwise.
     */
    live(
      frame: ZeropsBrowserFrame,
      holder: string | undefined,
      card: BrowserCallCard | undefined,
    ): ZeropsBrowserFrame {
      const call = holder === undefined ? undefined : running.get(holder);
      if (holder === undefined || call === undefined || card === undefined) return frame;
      call.card ??= card;
      call.revision += 1;
      return { ...frame, ...card, revision: call.revision, completeness: "complete" };
    },
  };
}
