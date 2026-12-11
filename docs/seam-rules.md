# Seam rules

Part of the [engineering rules](engineering-rules.md) (§1) for `zeropsio/mate`, `zeropsio/zcp` and
`zeropsio/mate-hq`. Read this file before changing what two separately released parts exchange: a
message, a wire type, an endpoint, a launch argument.

- **A spec is the contract of one seam** between separately released parts, in the repository of
  the side that owns it: `zeropsio/mate-hq:spec/` for HQ's seams, `zeropsio/zcp:docs/spec-mate.md`
  §2.8 for zcp↔Mate. It holds only what the other side is built against: messages, values,
  refusals, version rules. Behaviour of one side is that side's test sentences, never a spec line.
  A repository that owns no seam has no spec.
- **The spec changes first, then each side.** A change that crosses a seam changes every
  repository on it. A seam change that leaves one side on the old contract is unfinished.
- **Expand, move, cut.** Land and release each step as a complete change on its own: expand (the
  owner accepts the old and new contracts), then move each consumer to the new contract, then cut
  (the owner removes the old contract). No release waits on another repository's unreleased
  change.
- **Version rules come from the spec.** A seam keeps exactly the version rules its owning spec
  states, and no others. Inside one released part there is no compatibility code
  (engineering rules §3).
- **The producer's gate writes the contract and the consumer's gate reads it.** The producer's
  gate records its real handlers and decodes the recordings strictly by the spec's types; the
  consumer copies them at a pin and its gate decodes them strictly by its own real types
  ([testing rules](testing-rules.md)).
