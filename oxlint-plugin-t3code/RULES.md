# Design rules held by checks

The design system's machine-checked rules
([design system](../docs/internals/zerops/design-system.md) §5), each with the check that holds it.
A check that changes updates its row here in the same commit.

- **R1** — `client-runtime/src/zerops/**` is UI-free and platform-free
  - _Enforced by:_ `t3code/zerops-runtime-zones` (import prefixes, layer direction, account constructor ownership) +
    `t3code/no-platform-globals` (resolved globals)
- **R2** — Protected roots render only
  - _Enforced by:_ `t3code/protected-roots-render-only` (module-graph walk over the protected roots + explicit `WS_METHODS`
    read/allowed-command sets)
- **R3** — Tokens only
  - _Enforced by:_ `t3code/no-theme-escape-hatches` (semantic sinks) + `scripts/check-css-tokens.ts`
    (parser over declarations)
- **R4** — No legacy vocabulary in user-facing copy
  - _Enforced by:_ `t3code/no-legacy-vocabulary` (closed sink list, word boundaries)
- **R5** — One status resolver, one phrase producer
  - _Enforced by:_ `packages/shared/src/threadStatus.ts` + the vector test + `t3code/owner-map`
    (only the resolver reads a thread's status inputs)
  - _Test(s):_ `packages/shared/src/shared.unit.test.ts` (the one-resolver sentence: every vector
    through the resolver and its awareness phase)
- **R6** — No continuous repaint
  - _Enforced by:_ `scripts/check-css-motion.ts` (`animation`/`animation-iteration-count` with
    `infinite` ⇒ stepped helper or exception) + `t3code/no-infinite-motion` (`withRepeat(-1)`
    resolved to its import; `Spinner` by binding in the protected roots)
- **R7** — The theme is complete and legible
  - _Enforced by:_ a `packages/shared` test over `ZEROPS_THEME` × `THEME_COLOR_ROLES`
  - _Test(s):_ `packages/shared/src/shared.unit.test.ts` (the theme sentence: exact key equality both
    appearances; alpha 1; the named contrast pairs)
- **R8** — Generated copies are current
  - _Enforced by:_ `scripts/generate-theme-tokens.ts --check` in CI's `Check Guards` job
- **R9** — UI kit exports are used, not restyled
  - _Enforced by:_ `t3code/no-restyle` — `@shadcn/lint`'s no-restyle run as a fork guard through
    `oxlint-plugin-t3code/shadcnGuard.ts` (a `CollapsibleTrigger` is exempt); its ledger is reconciled by
    `scripts/check-guard-exceptions.ts` at every landing and in CI's `Check Guards` job
- **R10** — Class names are known and static
  - _Enforced by:_ `t3code/no-unknown-classes` + `t3code/require-static-classes` — `@shadcn/lint`
    against `apps/web/src/index.css` and its imports; both ledgers are reconciled the same way
- **R11** — Scale values, not arbitrary ones
  - _Enforced by:_ `t3code/no-arbitrary-values` (Tailwind arbitrary values where the theme has a
    token: `text-2xs`/`text-3xs`, `ease-drawer`, the gutters); its ledger is reconciled the same
    way; hand-written CSS sizes, corners and transition lengths between the scale's steps are held
    to a budget that only shrinks (`scripts/check-css-tokens.ts`)

- **R12** — Presses, links and fields are the kit's
  - _Enforced by:_ `t3code/no-raw-controls` (a `<button>`, `<a>`, `<input>`, `<textarea>` or `<select>`
    in the web client outside `components/ui`, the kit and the design harness, also one handed to a
    `render` prop that carries its own `className`); its ledger only shrinks

- **R13** — A surface draws with the kit and utilities, not a stylesheet
  - _Enforced by:_ `scripts/check-css-tokens.ts` (`WEB_STYLESHEETS`: the foundation, tokens, base,
    document, rendered markdown, fonts, the boot frame's geometry, the Mate face's drawing and the
    few rules no utility can say; a list that only shrinks); a surface's keyframes go in
    `apps/web/src/styles/motion-*.css`, which holds `@keyframes` only

- **R14** — Words in a `Text` variant's look are `Text`
  - _Enforced by:_ `t3code/prefer-text` (a plain element whose class string is exactly one variant's
    step, ink and weight, beside only what `Text` takes in `className`); its ledger only shrinks

- **R15** — An icon in a kit slot takes the slot's size
  - _Enforced by:_ `t3code/no-sized-slot-icon` (a lucide icon with a `size-*` class as a `Row`'s
    `lead` or directly inside a `Button`, `InlineButton`, `Badge` or menu item); its ledger only
    shrinks

- **R16** — A pressable item lights on `bg-item-hover` (a disclosure stays lit while open) and
  the one its list shows stands on `bg-item-picked`; a chosen value says itself in its own mark
  (`RadioRow`, `RadioCard`, a check box), never in a ground
  - _Enforced by:_ `t3code/prefer-item-grounds` (a theme ground or a step of the ink behind a
    `hover` variant, in a class string with no resting ground of its own); its ledger only shrinks

- **R17** — A failure is said in one form: an action's refusal is `Failure size="line"` (what
  failed, why, its one action, the source's words under Details), a value's error is `Text
  variant="error"`, a place that failed is `Failure`; a notice across a panel's edge is `Alert
  surface="band"`
  - _Enforced by:_ `t3code/prefer-failure` (a plain element whose class string is a failure's ink
    with a type step or an alert/status role, beside only its place); its ledger only shrinks

- **R18** — Machine text is the kit's: a block is `CodeBlock`, arriving lines `LogView`, one value to
  copy `CopyLine`, a change's size `DiffStat`
  - _Enforced by:_ `t3code/prefer-code-block` (a `<pre>` in the web client outside `components/ui`,
    the kit and the design harness); its ledger only shrinks

- **R19** — What floats is the kit's: a popup tied to a press or a point is `Popover`, `Tooltip` or
  `Menu` (a point is a virtual `anchor`), a layer over a surface is `Overlay`, a press over
  scrolling content is `FloatingAction`
  - _Enforced by:_ `t3code/no-hand-popup` (a plain element that is `fixed` or `absolute`, stacked
    with `z-*`, on a popup's ground: `bg-popover`, `popup-surface` or `shadow-popup`); its ledger
    only shrinks

- **R20** — A box is a kit piece: a `Card` form, a `ComposerFrame`, a `PictureFrame`, a
  `CodeFrame`, a `Toolbar`, a `MessageBubble`
  - _Enforced by:_ `t3code/no-hand-drawn-box` (a plain element whose class string holds, at rest, a
    box's radius and a ground); its ledger holds only drawings of their own, and only shrinks

- **R21** — A dot is a `Dot`, a count is a `Badge` count
  - _Enforced by:_ `t3code/prefer-marks` (a plain element that always draws `rounded-full` with a
    fill and a dot's size, 4 to 10 px, or with even figures in a dense step and a height); its
    ledger only shrinks

- **R22** — Dividers are a `List`'s or a `Separator`
  - _Enforced by:_ `t3code/no-hand-drawn-rules` (on a plain element in the web client: `divide-y`
    without `divide-x`, an item ruling itself by its place (`border-t first:border-t-0`, a
    `not-first:before:h-px` hairline), an unpositioned one-pixel element in the border's or the
    rule's ink, an empty element that only draws a rule); its ledger only shrinks

- **R23** — A quantity drawn as a shape is the kit's
  - _Enforced by:_ `t3code/prefer-meter` (a plain element whose inline style sizes a fill from data,
    a width in percent or a scale or slide along x, on a ground; or paints a small round swatch from
    data: `Meter`, `ShareBar`, `SeriesSwatch`); its ledger only shrinks

- **R24** — A page's title is its `PageHeader`'s
  - _Enforced by:_ `t3code/page-title-is-page-header` (an `<h1>` outside the kit, written or passed
    as a `render`); its ledger holds the heroes and bars that are not a page's head, and only shrinks

- **R25** — Every kit module has its section and its playground
  - _Enforced by:_ `t3code/kit-module-shown` (a module of `apps/web/src/components/ui` that no file of
    `apps/web/src/kit/sections` imports, or none of `apps/web/src/kit/playground`); its ledger only shrinks

- **R26** — Every surface has a flow
  - _Enforced by:_ `t3code/surface-in-flow` (a component module outside the kit that no flow reaches through
    value imports, or one a route imports that no flow imports itself) and `scripts/check-guard-exceptions.ts`
    refuses a diff that changes a listed surface and keeps its entry; its ledger only shrinks

- **R27** — A flow names a component and its fixtures, and decides nothing
  - _Enforced by:_ `t3code/flow-renders-only` (in `apps/web/src/design` outside the mount and the page: a module
    that is not a flow, its states or its fixtures; in those, a value import of a product function, hook or
    atom, a mount of its own, a read of the address or of a `window` global); its ledger holds the pages written
    before the rule, and only shrinks. A flow names its decision's closed set (`shows`) by a type import
    from the decision's own module, never through a re-export the product keeps for the kit

- **R28** — A key state has one name
  - _Enforced by:_ the typechecker (`defineFlow` in `apps/web/src/design/mount.tsx`: a state without a fixture, a
    fixture without a state, a kind of the surface's closed set that no state shows)

- **R29** — A press says HQ's answer, from the account's record
  - _Enforced by:_ `t3code/press-door` (in `apps/web/src`: an `operations.submit` or `submitZeropsWrite`
    whose answer is dropped, a `void` or bare statement whose chain takes neither its answer nor its
    refusal; or one whose function sets a `useState` around it, where `operations.press` and
    `operations.actOf` hold the press); its ledger counts down to its migration and only shrinks
