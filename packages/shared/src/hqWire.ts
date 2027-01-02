/**
 * The number of HQ's wire this web speaks: its socket names it at its opening (`wire`), its requests in
 * `X-HQ-Wire`. Raised with a change to what HQ and the web say to each other; what each number brought is
 * `zeropsio/mate-hq:spec/live.md`'s. HQ closes a socket below its lowest served number `4426`
 * (`HQ_STREAM_RELOAD_CLOSE`) and raises that number only once a web whose socket names the new one is
 * served, so the reload it asks for lands on a web it serves.
 *
 * From 19 a page reads no one-word Mate state and no older answer of its rights: HQ may leave them out.
 * From 20 it reads a Mate's conversations from their rows alone: a report may leave out `main` and `threads`.
 * From 21 it reads how a rollout stands from its `standing` alone: HQ may leave out `state`, `endedAt` and `failed`.
 */
export const HQ_WIRE_NUMBER = 21 as const;
