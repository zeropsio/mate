// @effect-diagnostics globalFetch:off -- This browser transport supplies the HQ client's native fetch port.
/** Browser transport for the account's shared HQ adapter and its operation executor. */
import { makeHqApi, type OpenHqSocket } from "../../zerops/hq/index.ts";
import { hearStructureSocket } from "../../zerops/hq/structureSocket.ts";
const openHqSocket: OpenHqSocket = (url, protocols, on) => {
  const socket = new WebSocket(url, protocols);
  hearStructureSocket(socket, on);
  return {
    // Sent only once open (the wire begins its segment then); what is sent to a socket already
    // closing is lost with it.
    send: (data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close: () => socket.close(),
  };
};

export const makeBrowserHqApi = (
  options: Omit<Parameters<typeof makeHqApi>[0], "fetch" | "openSocket">,
) =>
  makeHqApi({
    ...options,
    fetch: (input, init) => fetch(input, init),
    openSocket: openHqSocket,
  });
