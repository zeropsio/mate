import { ConnectAppWindowView } from "~/components/assistants/ConnectAppWindow";

import states from "./connect-app-window.states";
import { defineFlow } from "./mount";

type Props = Parameters<typeof ConnectAppWindowView>[0];

const ignore = () => {};
const at = (shown: Props["shown"], connected: Props["connected"] = null): Props => ({
  shown,
  connected,
  address: "https://hq.mate.example/mcp",
  onPick: ignore,
  onOpenChange: ignore,
});

export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: ConnectAppWindowView,
  frame: "page",
  states: {
    grid: at(null),
    chatgpt: at("chatgpt"),
    claude: at("claude"),
    grok: at("grok"),
    "claude-code": at("claude-code"),
    codex: at("codex"),
    other: at("other"),
    connected: at("chatgpt", { name: "ChatGPT", returnHost: "chatgpt.com" }),
  },
});
