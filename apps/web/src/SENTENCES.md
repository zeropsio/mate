next: RP12

- RP1 — A retired saved tab is discarded and its empty conversation panel stays closed
- RP2 — An open saved panel selects the first surviving tab when its active tab is unreadable
- RP3 — Unknown and malformed saved tabs are discarded while every readable tab can render its page
- RP4 — A saved prompt stash offers the readable prompts in order when an entry cannot be decoded
- RP5 — Stashing a prompt keeps every untouched saved entry in order, including unreadable entries
- RP6 — Taking a readable stashed prompt leaves even an unreadable entry with the same id in storage
- RP7 — An unreadable terminal layout defaults its thread and keeps other threads' layouts
- RP8 — An unreadable diff selection or render mode uses its default without losing other selections
- RP9 — A saved comparison base survives any storage version and an unreadable base in another repository
- RP10 — A corrupt saved editor is replaced with an available editor when opening a file
- RP11 — Opening a Draft's site focuses the browser tab at that address beside the conversation and reuses an existing tab for the same site.
