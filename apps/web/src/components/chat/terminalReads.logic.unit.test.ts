import { expect, it } from "vite-plus/test";
import { conversationTerminalReads } from "./terminalReads.logic";

const none = { asked: false, drawerOpen: false, drawerTerminals: 0, panelTerminals: false };

// witness: apps/web/src/components/chat/terminalReads.logic.ts |     list: input.asked || input.drawerOpen || input.drawerTerminals > 0 || input.panelTerminals, →     list: true,
it("CS-TERMREAD: A conversation reads its Mate's terminal list while a terminal is drawn or asked for, and its code checkouts only once one is asked for; breaks: every open of a conversation that shows no terminal subscribes to the terminal list and to one Git status per checkout", () => {
  expect(conversationTerminalReads(none)).toEqual({ list: false, checkouts: false });
  expect(conversationTerminalReads({ ...none, drawerOpen: true })).toEqual({
    list: true,
    checkouts: false,
  });
  expect(conversationTerminalReads({ ...none, drawerTerminals: 2 })).toEqual({
    list: true,
    checkouts: false,
  });
  expect(conversationTerminalReads({ ...none, panelTerminals: true })).toEqual({
    list: true,
    checkouts: false,
  });
  expect(conversationTerminalReads({ ...none, asked: true })).toEqual({
    list: true,
    checkouts: true,
  });
});
