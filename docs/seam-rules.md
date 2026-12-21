# Seam rules

Part of the [engineering rules](engineering-rules.md) (§1) for `zeropsio/mate`, `zeropsio/zcp`,
`zeropsio/mate-loader` and `zeropsio/mate-hq`. Read this file before changing what two separately released parts exchange: a
message, a wire type, an endpoint, a launch argument.

- **A spec is the contract of one seam** between separately released parts, in the repository of
  the side that owns it: `zeropsio/mate-hq:spec/` for HQ's seams, `zeropsio/zcp:docs/mate-contract.md`
  for zcp↔Mate, `zeropsio/mate-loader` for the release loader's files, requests and units. It holds only what the other side is built against: messages, values,
  refusals, version rules. Behaviour of one side is that side's test sentences, never a spec line.
  A repository that owns no seam has no spec.
- **The spec changes first, then each side.** A change that crosses a seam changes every
  repository on it. A seam change that leaves one side on the old contract is unfinished.
- **Expand, move, cut.** Land and release each step as a complete change on its own: expand (the
  owner accepts the old and new contracts), then move each consumer to the new contract, then cut
  (the owner removes the old contract). No release waits on another repository's unreleased
  change. The cut is due once every linked Mate runs the first release carrying the new
  contract, raising the client's floor to the oldest linked Mate; a flag the server answers goes
  one step later, once no client that reads it is still open.
- **An open value is the spec's word.** A value from a closed list that crosses a seam is strict
  unless its owning spec marks the field open. A reader decodes an open field through one function
  of its own, the same for every open field it reads: a value it does not know reads as unknown,
  keeps the word and never fails the record that carries it. A field stays strict where a missed
  value would act wrongly: a list a person approves (the reader refuses the action), a snapshot that
  replaces what the owner holds, a request, a protocol check, a value choosing retry or command
  behaviour. Making a field open is expand, move, cut: readers decode it open, then the producer
  sends the new value. A reader's T1 proves its open decoding with an invented value; its gate
  decodes the real recordings strictly.
- **Version rules come from the spec.** A seam keeps exactly the version rules its owning spec
  states, and no others. Inside one released part there is no compatibility code
  (engineering rules §3).
- **The producer's gate writes the contract and the consumer's gate reads it.** The producer's
  gate records its real handlers and decodes the recordings strictly by the spec's types; the
  consumer copies them at a pin and its gate decodes them strictly by its own real types
  ([testing rules](testing-rules.md)).
