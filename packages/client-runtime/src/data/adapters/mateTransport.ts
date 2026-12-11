// @effect-diagnostics globalFetch:error -- keep the native fetch boundary checked under every consumer's diagnostics.
/** Host-independent browser transport construction. Hosts supply targets and cookie policy. */
import * as Layer from "effect/Layer";
import { FetchHttpClient } from "effect/http";
import * as Socket from "effect/socket/Socket";
import { remoteHttpClientLayer } from "../../rpc/http.ts";
import { makeDescriptorShare } from "./descriptorShare.ts";
import { mateSocketAhead } from "./mateTicketAhead.ts";
import type { ExchangeClock } from "../../zerops/environments/exchange.ts";

/** Resolve at call time so session mocks and browser fetch instrumentation share the same port. */
export const browserTransportFetch: Parameters<typeof remoteHttpClientLayer>[0] = (input, init) =>
  // @effect-diagnostics-next-line globalFetch:off -- native fetch port for the Effect FetchHttpClient and account door protocols.
  globalThis.fetch(input, init);

export const browserHttpClientLayer = remoteHttpClientLayer(browserTransportFetch);
/**
 * The browser's sockets: a Mate's socket the page's boot entry opened at the address an attempt
 * dials is taken (`mateSocketAhead`), any other is opened.
 */
export const browserWebSocketLayer = Layer.succeed(Socket.WebSocketConstructor)((url, options) => {
  if (options !== undefined && typeof options !== "string" && !Array.isArray(options))
    throw new TypeError("The browser's socket takes no client options");
  return mateSocketAhead(url) ?? new globalThis.WebSocket(url, options);
});

export function browserPrimaryHttpLayer(credentials: NonNullable<RequestInit["credentials"]>) {
  return Layer.merge(
    browserHttpClientLayer,
    Layer.succeed(FetchHttpClient.RequestInit, { credentials }),
  );
}

export function makeBrowserMateDescriptors(clock: ExchangeClock) {
  return makeDescriptorShare({ clock, fetch: browserTransportFetch });
}
