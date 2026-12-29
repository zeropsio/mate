import type { HqAssistant } from "@t3tools/shared/hqAssistants";

import { ConnectedAppsView } from "~/components/assistants/ConnectedAppsSettings";

import states from "./connected-apps.states";
import { defineFlow } from "./mount";

type Props = Parameters<typeof ConnectedAppsView>[0];
type StateId = (typeof states.states)[number]["id"];

const TODAY = "2026-12-29";
const ignore = () => {};
const page = (assistants: Props["assistants"]): Props => ({
  assistants,
  organization: "Acme",
  today: TODAY,
  onConnect: ignore,
});

const CHATGPT: HqAssistant = {
  id: "a-chatgpt",
  name: "ChatGPT",
  returnHost: "chatgpt.com",
  mayAsk: true,
  connectedAt: "2026-12-20T09:12:00Z",
  usedOn: TODAY,
};
const CLAUDE_CODE: HqAssistant = {
  id: "a-claude-code",
  name: "Claude Code",
  returnHost: "127.0.0.1:53682",
  mayAsk: true,
  connectedAt: "2026-12-12T16:40:00Z",
  usedOn: "2026-12-21",
};
const GROK: HqAssistant = {
  id: "a-grok",
  name: "Grok",
  returnHost: "grok.com",
  mayAsk: false,
  connectedAt: "2026-12-28T11:02:00Z",
  usedOn: null,
};

const drawn: Record<StateId, Props> = {
  reading: page(null),
  none: page({ allowed: true, mine: [] }),
  apps: page({ allowed: true, mine: [GROK, CHATGPT, CLAUDE_CODE] }),
  "unknown-host": page({
    allowed: true,
    mine: [{ ...CHATGPT, id: "a-lookalike", returnHost: "chatgpt-tools.example" }, CHATGPT],
  }),
  off: page({ allowed: false, mine: [] }),
};

export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: ConnectedAppsView,
  frame: "page",
  states: drawn,
});
