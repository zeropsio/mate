/**
 * The apps "Use Mate in another app" shows how to connect, each with its steps as the other side
 * names its own presses, and the window's one opener, for every place that opens it (⌘K, Settings).
 */
import { create } from "zustand";

export type ConnectAppId = "chatgpt" | "claude" | "grok" | "claude-code" | "codex" | "other";

/** A piece of a step: words, a press's name on the other side, a page to open, or what to paste. */
export type ConnectStepPart =
  | string
  | { readonly press: string }
  | { readonly open: string }
  | { readonly copy: "address" | { readonly command: (address: string) => string } };

export interface ConnectApp {
  readonly id: ConnectAppId;
  readonly name: string;
  readonly steps: ReadonlyArray<ReadonlyArray<ConnectStepPart>>;
}

const PASTE: ReadonlyArray<ConnectStepPart> = ["Paste this address:", { copy: "address" }];
/** Mate's own page, which a command opens in the browser. */
const CONNECT_HERE: ReadonlyArray<ConnectStepPart> = [
  "On the page that opens, press",
  { press: "Connect" },
];

export const CONNECT_APPS: ReadonlyArray<ConnectApp> = [
  {
    id: "chatgpt",
    name: "ChatGPT",
    steps: [
      ["Open", { open: "chatgpt.com/plugins" }],
      ["Press", { press: "+" }, "then", { press: "Add custom MCP server" }],
      PASTE,
      ["Choose", { press: "OAuth" }, "then", { press: "Connect" }],
    ],
  },
  {
    id: "claude",
    name: "Claude",
    steps: [
      ["Open", { press: "Settings" }, "then", { press: "Connectors" }],
      ["Press", { press: "Add custom connector" }],
      PASTE,
      ["Press", { press: "Connect" }],
    ],
  },
  {
    id: "grok",
    name: "Grok",
    steps: [
      ["Open", { open: "grok.com/connectors" }],
      ["Press", { press: "New Connector" }, "then", { press: "Custom" }],
      PASTE,
    ],
  },
  {
    id: "claude-code",
    name: "Claude Code",
    steps: [
      [
        "Run in a terminal:",
        {
          copy: {
            command: (address) =>
              `claude mcp add --transport http --scope user mate ${address} && claude mcp login mate`,
          },
        },
      ],
      CONNECT_HERE,
    ],
  },
  {
    id: "codex",
    name: "Codex",
    steps: [
      // It signs in by itself as it adds a server that asks for it.
      [
        "Run in a terminal:",
        { copy: { command: (address) => `codex mcp add mate --url ${address}` } },
      ],
      CONNECT_HERE,
    ],
  },
  {
    id: "other",
    name: "Another app",
    steps: [["Add a remote MCP server with this address:", { copy: "address" }], ["Sign in"]],
  },
];

/** The window, open on the grid (`null`) or on one app's steps; closed where it is `false`. */
export const useConnectAppWindow = create<{
  readonly shown: ConnectAppId | null | false;
  readonly open: () => void;
  readonly pick: (app: ConnectAppId | null) => void;
  readonly close: () => void;
}>()((set) => ({
  shown: false,
  open: () => set({ shown: null }),
  pick: (app) => set({ shown: app }),
  close: () => set({ shown: false }),
}));
