export default {
  title: "Let an app use Mate",
  area: "Settings",
  states: [
    { id: "opening", label: "Reading what the app asks", shows: "opening" },
    { id: "ask", label: "ChatGPT asks to look and ask", shows: "ask" },
    { id: "ask-look", label: "An app that only wants to look", shows: "ask" },
    {
      id: "ask-unknown-host",
      label: "A name the host does not back: the host leads",
      shows: "ask",
    },
    { id: "ask-terminal", label: "Claude Code from this computer", shows: "ask" },
    { id: "ask-long", label: "A long name, host and organization", shows: "ask" },
    { id: "connecting", label: "Connect waits inside its press", shows: "ask" },
    { id: "refused", label: "HQ refused Connect", shows: "ask" },
    { id: "connected", label: "Connected, its way back not followed", shows: "connected" },
    { id: "stale-known", label: "Too old, after the app was read", shows: "stale" },
    { id: "stale", label: "Too old, or no request at all", shows: "stale" },
    { id: "off", label: "The organization turned connected apps off", shows: "off" },
    { id: "away", label: "Mate's servers aren't reachable", shows: "away" },
  ],
} as const;
