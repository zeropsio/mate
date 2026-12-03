import { ThreadId } from "@t3tools/contracts";

import { ClosedChatsMenuGroup } from "~/components/chat/ClosedChatsMenu";
import { ConversationStripView } from "~/components/chat/ConversationStrip";
import type { LineClosedChats } from "~/components/chat/ConversationStrip.logic";

import states from "./closed-chats.states";
import { defineFlow } from "./mount";

type StripProps = Parameters<typeof ConversationStripView>[0];

const ignore = () => {};
const strip = (model: LineClosedChats): StripProps => ({
  mate: {
    name: "Fen",
    tint: "amber",
    face: "idle",
    open: true,
    threadId: ThreadId.make("fen-main"),
    tooltip: "Review the login flow",
  },
  chats: null,
  closedChats: <ClosedChatsMenuGroup model={model} onReopen={ignore} onRetry={ignore} />,
  crew: null,
  renameField: null,
  renderCrewmateMenu: () => null,
  onOpen: ignore,
  onCloseChat: ignore,
  onRename: null,
});

const reading = strip({ chats: [], status: { kind: "loading" } });

export default defineFlow<
  (typeof states.states)[number],
  StripProps,
  LineClosedChats["status"]["kind"]
>(states, {
  view: ConversationStripView,
  frame: "conversation",
  states: {
    "closed-chats": {
      kind: "arrival",
      initial: reading,
      props: strip({
        chats: [
          { id: ThreadId.make("fen-login"), title: "Fix the flaky login test" },
          { id: ThreadId.make("fen-redirect"), title: "Trace the sign-in redirect" },
        ],
        status: { kind: "ready" },
      }),
    },
    "reading-closed-chats": reading,
    "no-closed-chats": strip({ chats: [], status: { kind: "empty" } }),
    "closed-chats-unavailable": strip({
      chats: [],
      status: { kind: "unavailable", message: "The Mate didn't answer the archive read." },
    }),
  },
});
