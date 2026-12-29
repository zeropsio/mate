import type { HqAssistantRequest } from "@t3tools/shared/hqAssistants";

import { ConnectAssistantView } from "~/components/zerops/ConnectAssistantPage";

import states from "./connect-assistant.states";
import { defineFlow } from "./mount";

type Props = Parameters<typeof ConnectAssistantView>[0];
type StateId = (typeof states.states)[number]["id"];

const ignore = () => {};

const CHATGPT: HqAssistantRequest = {
  name: "ChatGPT",
  returnHost: "chatgpt.com",
  mayAsk: true,
  declineUrl: "https://chatgpt.com/connector_platform_oauth_redirect?error=access_denied",
};

const showing = (shown: Props["shown"], organization = "Acme"): Props => ({
  shown,
  organization,
  onConnect: ignore,
  onNotNow: ignore,
  onAgain: ignore,
});
const ask = (request: HqAssistantRequest, connecting = false, failure: string | null = null) =>
  showing({ kind: "ask", request, connecting, failure });

const drawn: Record<StateId, Props> = {
  opening: showing({ kind: "opening" }),
  ask: ask(CHATGPT),
  "ask-look": ask({ ...CHATGPT, name: "Claude", returnHost: "claude.ai", mayAsk: false }),
  "ask-unknown-host": ask({ ...CHATGPT, returnHost: "chatgpt-tools.example" }),
  "ask-terminal": ask({ ...CHATGPT, name: "Claude Code", returnHost: "127.0.0.1:53682" }),
  "ask-long": showing(
    {
      kind: "ask",
      request: {
        ...CHATGPT,
        name: "Research assistant for the harbour office's booking and payments team",
        returnHost: "assistants.harbour-office-booking-and-payments.example",
      },
      connecting: false,
      failure: null,
    },
    "Northern Ferries and Harbour Services",
  ),
  connecting: ask(CHATGPT, true),
  refused: ask(CHATGPT, false, "Mate's servers aren't reachable. Try again shortly."),
  connected: showing({ kind: "connected", request: CHATGPT }),
  "stale-known": showing({ kind: "stale", request: CHATGPT }),
  stale: showing({ kind: "stale", request: null }),
  off: showing({ kind: "off" }),
  away: showing({ kind: "away" }),
};

export default defineFlow<(typeof states.states)[number], Props, Props["shown"]["kind"]>(states, {
  view: ConnectAssistantView,
  frame: "page",
  states: drawn,
});
