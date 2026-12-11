/**
 * What a conversation reads of its Mate's terminals. Their list (`subscribeTerminalMetadata`)
 * names the terminals drawn and the ids a new one may not take; the code checkouts
 * (`subscribeVcsStatus`, one per checkout) name the folder a new one starts in. Neither is drawn by
 * an open that shows no terminal, so neither is read for one.
 */
export function conversationTerminalReads(input: {
  /** A terminal was asked for here: opened, split or added. */
  readonly asked: boolean;
  /** The terminal drawer is open. */
  readonly drawerOpen: boolean;
  /** Terminals the drawer holds, open or not. */
  readonly drawerTerminals: number;
  /** The side panel holds a terminal surface. */
  readonly panelTerminals: boolean;
}): { readonly list: boolean; readonly checkouts: boolean } {
  return {
    list: input.asked || input.drawerOpen || input.drawerTerminals > 0 || input.panelTerminals,
    checkouts: input.asked,
  };
}
