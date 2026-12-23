// @effect-diagnostics globalFetch:error -- keep the native fetch boundary checked under every consumer's diagnostics.
/** The browser's fetch as the app's transports use it. Imports nothing, for the page's boot entry. */

/** Resolve at call time so session mocks and browser fetch instrumentation share the same port. */
export const browserTransportFetch = (
  input: Parameters<typeof globalThis.fetch>[0],
  init?: Parameters<typeof globalThis.fetch>[1],
): Promise<Response> =>
  // @effect-diagnostics-next-line globalFetch:off -- native fetch port for the Effect FetchHttpClient and account door protocols.
  globalThis.fetch(input, init);
