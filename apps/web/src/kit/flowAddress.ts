/**
 * What a design harness page's address says: its state, its appearance, whether the kit frames it
 * and whether it is captured bare. The kit, the harness page and its state switch read it here.
 */
/** The appearance a harness page draws in. */
export type FlowTheme = "light" | "dark";

/** The one query parameter that names a harness page's appearance: `?theme=dark`, else light. */
const THEME_PARAM = "theme";

/** The appearance a harness page's query asks for (`harnessPage.ts` paints it). */
export const flowThemeOf = (search: string): FlowTheme =>
  new URLSearchParams(search).get(THEME_PARAM) === "dark" ? "dark" : "light";

/**
 * The query parameter the kit's frames add, `?kit=frame`: the page leaves out its own list of
 * states, which the kit's picker stands for. Opened alone it keeps it.
 */
const FRAME_PARAM = "kit";
const FRAMED = "frame";

/** Whether the kit frames the page that has this query (`harnessPage.ts` reads it). */
export const flowFramedOf = (search: string): boolean =>
  new URLSearchParams(search).get(FRAME_PARAM) === FRAMED;

/**
 * A state's page in one appearance: the flow's address, the state's query, then its theme, and
 * the kit's mark when it draws in the kit's frame.
 */
export const flowSrc = (
  flow: KitFlow,
  state: KitFlowState | undefined,
  theme: FlowTheme | undefined,
  { framed = false }: { readonly framed?: boolean } = {},
): string => {
  const params = new URLSearchParams(state?.search ?? "");
  if (theme !== undefined) params.set(THEME_PARAM, theme);
  if (framed) params.set(FRAME_PARAM, FRAMED);
  const query = params.toString();
  return query === "" ? flow.href : `${flow.href}?${query}`;
};

export interface KitFlowState {
  /** Unique in its flow, `idle`. */
  readonly id: string;
  /** A few words for what the page shows, `Idle`. */
  readonly label: string;
  /** The query, without `?` and without its theme, that shows it; empty for the page's default. */
  readonly search: string;
}

export interface KitFlow {
  /** The page's name, `design-git` for `design-git.html`. */
  readonly id: string;
  readonly title: string;
  /** The page's address, from the app's base: a frame on any page finds it. */
  readonly href: string;
  /** The module the harness page loads. */
  readonly module: string;
  /** The part of the product it shows: `Conversation`. */
  readonly area?: string;
  /** Every state the page shows by its address, the default first. */
  readonly states?: readonly KitFlowState[];
}

/**
 * The query parameter a capture adds, `?bare=1`: the page draws without its state switch, so a
 * Look's picture holds the surface alone.
 */
const BARE_PARAM = "bare";

/** Parameters that dress a page rather than choose its state. */
const DRESSING: ReadonlySet<string> = new Set([THEME_PARAM, FRAME_PARAM, BARE_PARAM]);

/** A query's state parameters, sorted, without its dressing: two queries for one state agree. */
const stateKeyOf = (search: string): string => {
  const params = new URLSearchParams(search);
  for (const name of DRESSING) params.delete(name);
  params.sort();
  return params.toString();
};

/** A design page's state switch: the states it lists and the one the address shows. */
export interface StateSwitch {
  readonly states: readonly KitFlowState[];
  /** The state the address shows; unset when the address names a state the page does not list. */
  readonly current: KitFlowState | undefined;
}

/**
 * Whether a design page with these states, at this query, draws its state switch, and what it
 * holds: every page with more than one state does, except inside the kit's frame (the kit's picker
 * stands for it) and in a bare capture. A page opened without a state shows its default, its first.
 */
export const stateSwitchOf = (
  states: readonly KitFlowState[] | undefined,
  search: string,
): StateSwitch | undefined => {
  if (states === undefined || states.length < 2) return undefined;
  const params = new URLSearchParams(search);
  if (params.get(FRAME_PARAM) === FRAMED || params.get(BARE_PARAM) === "1") return undefined;
  const key = stateKeyOf(search);
  const current =
    states.find((candidate) => stateKeyOf(candidate.search) === key) ??
    (key === "" ? states[0] : undefined);
  return { states, current };
};

/** The address of a page's state picked in its switch, in the appearance its query holds. */
export const pickedStateSrc = (flow: KitFlow, state: KitFlowState, search: string): string =>
  flowSrc(
    flow,
    state,
    new URLSearchParams(search).has(THEME_PARAM) ? flowThemeOf(search) : undefined,
  );
