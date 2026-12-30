/**
 * The Vault page: one environment's values beside a Mate's conversation, in one scroll, built from
 * the side panel's parts (`PanelPageParts`). The search, Add and the "⋯" stand on the page's first
 * line (`PanelTools`). On top, a row per thing that needs the person (values its apps don't run
 * yet, values not set, secrets anyone can read). Then a group per vault: what every app gets, each app's own,
 * the services Zerops runs, folded, and last the Mate's own (which only the Mate reads). Each value
 * is a row: its name over its key, its value at the right, unfolding in place.
 * Edit as text sits behind the "⋯", one part at a time, and goes through a review.
 *
 * `VaultPanelBody` draws a view it is given and reports writes and restarts; the container
 * (`VaultPanelContainer.tsx`) feeds it from the account's `vault` projection and operations; the
 * harness (`/design-vault.html`) draws it over the fixture.
 */
import { vaultRemoval } from "@t3tools/client-runtime/data";
import type {
  Underway,
  VaultImpact,
  VaultRestarts,
  VaultRevealed,
  VaultScope,
  VaultScopeRef,
  VaultValue,
  VaultView,
  VaultWrite,
} from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { failureWords } from "@t3tools/shared/failureWords";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { EllipsisIcon, KeyRoundIcon, PlusIcon, TextIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  Children,
  isValidElement,
} from "react";

import { useNowMs } from "~/zerops/useNowMs";
import { untoldWords, type VaultSave, type VaultSaved } from "~/zerops/vaultRestartsAtHq";

import {
  PanelEmpty,
  PanelFailure,
  PanelGroup,
  PanelPageBody,
  PanelReading,
  PanelRowEnd,
  PanelRows,
  PanelSearch,
  PanelTools,
} from "../../sidePanel/PanelPageParts";
import { PageTop } from "../../settingsNext/PageTop";
import { PageRow, PageRows } from "../../settingsNext/pageRows";
import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { LogoTile } from "../../ui/logo-tile";
import { PageBody } from "../../ui/page";
import { Section } from "../../ui/section";
import { EmptyState } from "../../ui/empty";
import { Failure } from "../../ui/failure";
import { List } from "../../ui/list";
import { ServiceKindTile } from "../primitives";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import {
  notRestartedWords,
  restartedWords,
  restartingWords,
  type RestartsEnded,
} from "./readerRestarts";
import {
  impactLine,
  notLiveLine,
  notLiveTarget,
  overtakenLine,
  refusalWords,
  vaultName,
  vaultRowKey,
} from "./vault.logic";
import { VaultAddCard, VaultReview, VaultTextEditor } from "./VaultEditors";
import {
  looksSecret,
  serviceWords,
  vaultGroups,
  vaultNeeds,
  vaultSections,
  type VaultEntry,
  type VaultSection,
} from "./vaultGroups.logic";
import { VaultLines } from "./VaultLines";
import { VaultPartName } from "./VaultPartName";
import {
  VaultFold,
  VaultManagedRow,
  VaultManagedRows,
  VaultRow,
  type VaultRowActivity,
} from "./VaultRow";
import { reviewAfter } from "./vaultReview.logic";
import {
  diffVaultText,
  openVaultText,
  pasteIntoText,
  reviewedWrites,
  vaultToText,
  type VaultText,
  type VaultTextEdit,
} from "./vaultText.logic";

export type VaultWriteOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: string | null;
      readonly message: string | null;
      /** Zerops may hold it all the same (`vaultOutcome`). */
      readonly unsure?: true;
    };

/** What the viewer is offered on a place or a row: writing it, and showing its hidden value. */
export interface VaultOffer {
  readonly edit: boolean;
  readonly reveal: boolean;
}

export interface VaultPanelBodyProps {
  readonly view: VaultView;
  /** Beside a Mate, it makes things live with the next message; else the person restarts. */
  readonly actor: "mate" | "environment";
  /** Whose environment: the Mate's face and name, or the environment's name without one. */
  readonly who:
    | {
        readonly kind: "mate";
        readonly name: string;
        readonly tint: MateTintId;
        readonly shape?: MateShapeId | undefined;
      }
    | { readonly kind: "environment"; readonly name: string };
  readonly impactOf: (scope: VaultScopeRef, write: VaultWrite) => VaultImpact;
  readonly onWrite: (scope: VaultScopeRef, write: VaultWrite) => Promise<VaultWriteOutcome>;
  /**
   * What a save restarts, read before it: the running services that read what it writes, once
   * each however many values change, and the readers that run nothing now. None restart without it.
   */
  readonly restartsOf?: (scope: VaultScopeRef, writes: ReadonlyArray<VaultWrite>) => VaultRestarts;
  /**
   * Restarts them around the save: starts their restarts, writes through `writeAll` (called
   * once), and says which restarted and which did not, and why; `null` where Zerops refused it
   * all, so nothing restarts. An `unsure` save restarts them only where the value stands. A plan
   * that restarts nothing tells HQ what was saved.
   */
  readonly onRestartReaders?: (
    plan: VaultRestarts,
    save: VaultSave,
    writeAll: () => Promise<VaultSaved>,
  ) => Promise<RestartsEnded | null>;
  readonly onRestart: (serviceId: string) => void;
  /** Each service's restart under way or not done, by service, whoever pressed it; none without. */
  readonly restarts?: Readonly<Record<string, Underway>>;
  /** A link to an app's deploy config, drawn by whoever knows the workspace; none without one. */
  readonly renderDeployConfig?: (hostname: string) => ReactNode;
  /** Decrypts a secret for the person who asks to see it; no Show without it. */
  readonly onReveal?: (scope: VaultScopeRef, id: string) => Promise<VaultRevealed>;
  /**
   * What the viewer is offered on each place and row, by its id: a row opens its editor and shows
   * Show only where offered. Every press where absent.
   */
  readonly offerOf?: (id: string) => VaultOffer;
  /** The closed row's summary, for a surface that keeps values masked while listing them. */
  readonly renderValueSummary?: (scope: VaultScope, value: VaultValue) => ReactNode;
  /** The clock relative times are read against; now when absent. */
  readonly nowMs?: number;
  /** Reads the vault again after a read that failed: *Try again*; none without it. */
  readonly onRetry?: () => void;
  /**
   * Where the page starts, for the design harness that shows each of its states; the list, every
   * row closed, where absent.
   */
  readonly start?: VaultPanelStart;
  /**
   * `page`: the vault's own page under its place or Mate, in the page's sections and rows, its
   * groups headed by who reads them; the panel beside a chat where absent.
   */
  readonly look?: "panel" | "page";
  /** A page's own line over it, its name and way back: *Add a value* is its press. */
  readonly top?: { readonly name: string | undefined; readonly back: ReactElement } | undefined;
}

/**
 * Who reads a part's values, as a vault page heads them: "Every app reads these", "Only bot reads
 * these", "Only Fen reads this".
 */
function readersHeading(
  scope: {
    readonly kind: string;
    readonly hostname: string | null;
    readonly values: ReadonlyArray<unknown>;
  },
  mateName: string | null,
): string {
  if (scope.kind !== "mate" && scope.hostname === null) return "Every app reads these";
  const who = scope.kind === "mate" ? (mateName ?? "this Mate") : scope.hostname;
  return `Only ${who ?? "this app"} reads ${oneOrMany(scope.values.length, "this", "these")}`;
}

/**
 * The presses one value shows where a surface draws only what is offered on it (`offerOf`, by the
 * value's id): its editor, and Show of a hidden one; every press where nothing limits them.
 */
export function vaultPresses(
  offerOf: ((id: string) => { readonly edit: boolean; readonly reveal: boolean }) | undefined,
  value: Pick<VaultValue, "id" | "sensitive">,
): { readonly edit: boolean; readonly reveal: boolean } {
  if (offerOf === undefined) return { edit: true, reveal: true };
  const offer = offerOf(value.id);
  return { edit: offer.edit, reveal: offer.reveal && value.sensitive };
}

/** How many values a page holds before it offers to find one among them. */
const FIND_FROM = 10;

/** A vault page's values in the page's rows, each with the room round it a `PageRow` keeps. */
function ValueRows({ children }: { readonly children: ReactNode }) {
  return (
    <PageRows>
      {Children.toArray(children).map((child) => (
        <div className="px-2.5 py-1" key={isValidElement(child) ? child.key : String(child)}>
          {child}
        </div>
      ))}
    </PageRows>
  );
}

/** A group of a vault page: a section of the page, its heading saying who reads it. */
function PageGroup({
  title,
  // A page's heading says who reads its values, not how many.
  count: _count,
  action,
  children,
  ...data
}: {
  readonly title: ReactNode;
  readonly count?: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
} & { readonly [name: `data-${string}`]: string | undefined }) {
  return (
    <Section action={action} title={title} {...data}>
      {children}
    </Section>
  );
}

/** A state the page can start in: a search, a row or a service open, an editor. */
export type VaultPanelStart =
  | { readonly kind: "search"; readonly query: string }
  | { readonly kind: "open"; readonly scopeId: string; readonly valueId: string }
  | { readonly kind: "made"; readonly scopeId: string }
  | { readonly kind: "add" }
  | { readonly kind: "text" | "review"; readonly scopeId: string; readonly text: VaultText };

function startMode(
  scopes: VaultPanelBodyProps["view"]["scopes"],
  start: VaultPanelStart | undefined,
): Mode {
  if (start === undefined) return { kind: "list" };
  if (start.kind === "add") return { kind: "add" };
  if (start.kind !== "text" && start.kind !== "review") return { kind: "list" };
  const scope = scopes.find((candidate) => candidate.id === start.scopeId);
  if (scope === undefined) return { kind: "list" };
  const edit = openVaultText(scope, start.text);
  return start.kind === "text" ? textMode(scope.id, edit) : reviewMode(scope, edit);
}

/** A part edited as text. */
const textMode = (scopeId: string, { opened, text }: VaultTextEdit): Mode => ({
  kind: "text",
  scopeId,
  opened,
  text,
});

/** A part's text in review: the writes it makes. */
function reviewMode(scope: VaultScope, { opened, text }: VaultTextEdit): Mode {
  const { writes } = diffVaultText(scope, { opened, text });
  return { kind: "review", scopeId: scope.id, opened, text, writes, unsaved: new Set() };
}

const SETTLE_MS = 1400;
const IMPACT_MS = 8000;
const FLASH_MS = 1500;

type Mode =
  | { readonly kind: "list" }
  | { readonly kind: "add" }
  | ({ readonly kind: "text"; readonly scopeId: string } & VaultTextEdit)
  | ({
      readonly kind: "review";
      readonly scopeId: string;
      /** As last applied, or as the review was opened; the ones shown are read off the vault now. */
      readonly writes: ReadonlyArray<VaultWrite>;
      /** The keys the last apply tried and did not save. */
      readonly unsaved: ReadonlySet<string>;
    } & VaultTextEdit);

interface Local {
  /** Writes this panel sent and has not heard back about, by row key. */
  readonly sending: ReadonlySet<string>;
  readonly refused: ReadonlyMap<string, string>;
  /**
   * Rows that just saved: their check, then their impact line until it times out — held while
   * the services that read them restart.
   */
  readonly settled: ReadonlyMap<
    string,
    { readonly at: number; readonly line: string | null; readonly held?: boolean }
  >;
}

const NO_RESTARTS: Readonly<Record<string, Underway>> = {};
const EMPTY_LOCAL: Local = { sending: new Set(), refused: new Map(), settled: new Map() };

export function VaultPanelBody(props: VaultPanelBodyProps) {
  const { view } = props;
  const openedMs = useNowMs(false);
  const [clock, setClock] = useState(openedMs);
  const nowMs = props.nowMs ?? clock;
  const { start } = props;
  const [query, setQuery] = useState(start?.kind === "search" ? start.query : "");
  const [openRow, setOpenRow] = useState<string | null>(
    start?.kind === "open" ? vaultRowKey(start.scopeId, start.valueId) : null,
  );
  const [openMade, setOpenMade] = useState<ReadonlySet<string>>(
    () => new Set(start?.kind === "made" ? [start.scopeId] : []),
  );
  const [flash, setFlash] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(() => startMode(view.scopes, start));
  const [applying, setApplying] = useState(false);
  const [local, setLocal] = useState<Local>(EMPTY_LOCAL);
  const restarts = props.restarts ?? NO_RESTARTS;
  // A removal's restarts, said on the panel since its row is gone: held while they run.
  const [notice, setNotice] = useState<{ readonly line: string; readonly held: boolean } | null>(
    null,
  );
  const root = useRef<HTMLDivElement>(null);

  const mateName = props.who.kind === "mate" ? props.who.name : null;
  // The page and the panel draw the same vault in their own groups and rows.
  const page = props.look === "page";
  const Group = page ? PageGroup : PanelGroup;
  const Rows = page ? ValueRows : PanelRows;
  const q = query.trim();
  const writable = view.scopes.filter((scope) => scope.editable);

  // A settled row's check and impact line go on their own, each at its instant: one timer, armed
  // at the earliest still ahead, then at the next.
  useEffect(() => {
    const instants = [...local.settled.values()].flatMap((entry) =>
      entry.held === true ? [entry.at + SETTLE_MS] : [entry.at + SETTLE_MS, entry.at + IMPACT_MS],
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const now = Date.now();
      const next = Math.min(...instants.filter((instant) => instant > now));
      if (!Number.isFinite(next)) return;
      timer = setTimeout(() => {
        const at = Date.now();
        setClock(at);
        setLocal((current) => {
          const settled = new Map(
            [...current.settled].filter(
              ([, entry]) => entry.held === true || at - entry.at < IMPACT_MS,
            ),
          );
          return settled.size === current.settled.size ? current : { ...current, settled };
        });
        arm();
      }, next - now);
    };
    arm();
    return () => clearTimeout(timer);
  }, [local.settled]);

  useEffect(() => {
    if (notice === null || notice.held) return;
    const timer = setTimeout(() => setNotice(null), IMPACT_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (flash === null) return;
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);

  const activityOf = (scope: VaultScope, key: string): VaultRowActivity => {
    const rowKey = vaultRowKey(scope.id, key);
    if (local.sending.has(rowKey)) return { kind: "busy" };
    const refused = local.refused.get(rowKey);
    if (refused !== undefined) return { kind: "refused", reason: refused };
    const settled = local.settled.get(rowKey);
    if (settled !== undefined) {
      return { kind: "settled", line: settled.line, check: nowMs - settled.at < SETTLE_MS };
    }
    return { kind: "idle" };
  };

  /** Says one line on each saved row: restarting while held, then how the restarts ended. */
  const settleRows = (rowKeys: ReadonlyArray<string>, line: string | null, held: boolean) => {
    if (rowKeys.length === 0) return;
    setLocal((current) => {
      const at = Date.now();
      setClock(at);
      const settled = new Map(current.settled);
      for (const rowKey of rowKeys) {
        const before = settled.get(rowKey);
        // A restart that ends keeps the row's check moment; its line times out from now.
        settled.set(rowKey, { at: held ? (before?.at ?? at) : at, line, held });
      }
      return { ...current, settled };
    });
  };

  // HQ keeps what a stage or production misses, never what a Mate's own vault does.
  const tellsHq = props.actor === "environment";

  /** Says on each saved row why HQ did not hear of it, until the row is written again. */
  const sayUntold = (rowKeys: ReadonlyArray<string>, reason: string | null | undefined) => {
    if (!tellsHq || reason === null || reason === undefined) return;
    setLocal((current) => {
      const refused = new Map(current.refused);
      for (const rowKey of rowKeys) refused.set(rowKey, untoldWords(reason));
      return { ...current, refused };
    });
  };

  /**
   * Restarts what a save's values reach around its writes (`writeAll`: the rows it saved and the
   * removal it names, `null` where none was written), then says on the saved rows how it ended —
   * a removal, whose row is gone, on the panel. An `unsure` save is said saved once its readers
   * restarted: they do only where the value stands.
   */
  const restartAround = async (
    plan: VaultRestarts,
    save: VaultSave,
    writeAll: () => Promise<{
      readonly rowKeys: ReadonlyArray<string>;
      readonly removed: string | null;
      readonly unsure?: true;
    } | null>,
  ) => {
    if (props.onRestartReaders === undefined || (plan.restart.length === 0 && !tellsHq)) {
      await writeAll();
      return;
    }
    let rowKeys: ReadonlyArray<string> = [];
    if (plan.restart.length === 0) {
      // Each row says its own end (`writeOne`): nothing restarts to be said after it.
      const ended = await props.onRestartReaders(plan, save, async () => {
        const written = await writeAll();
        if (written === null) return "refused";
        ({ rowKeys } = written);
        return written.unsure === true ? "unsure" : "written";
      });
      sayUntold(rowKeys, ended?.untold);
      return;
    }
    let removed: string | null = null;
    let unsure = false;
    const ended = await props.onRestartReaders(plan, save, async () => {
      const written = await writeAll();
      if (written === null) return "refused";
      ({ rowKeys, removed } = written);
      unsure = written.unsure === true;
      if (unsure) return "unsure";
      if (removed === null) settleRows(rowKeys, restartingWords(plan.restart), true);
      else setNotice({ line: `Removed ${removed} · ${restartingWords(plan.restart)}`, held: true });
      return "written";
    });
    if (ended === null) return;
    const { restarted, failed } = ended;
    if (unsure) {
      // Not found by HQ either: the rows go on saying that Zerops did not answer.
      if (restarted.length === 0) return;
      setLocal((current) => {
        const refused = new Map(current.refused);
        for (const rowKey of rowKeys) refused.delete(rowKey);
        return { ...current, refused };
      });
      setMode((current) =>
        current.kind === "review"
          ? (reviewAfter(
              current,
              [...current.unsaved],
              new Set(
                save.keys.filter(
                  (key) => key === removed || rowKeys.includes(vaultRowKey(current.scopeId, key)),
                ),
              ),
            ) ?? { kind: "list" })
          : current,
      );
    }
    const said =
      failed === null
        ? restartedWords(restarted, plan.notRunning, plan.deploying)
        : [restartedWords(restarted, []), notRestartedWords(failed)]
            .filter((part): part is string => part !== null)
            .join(" · ");
    if (removed !== null)
      setNotice({ line: `Removed ${removed} · ${said ?? "done"}`, held: false });
    else settleRows(rowKeys, said === null ? null : `Saved · ${said}`, false);
    sayUntold(rowKeys, ended.untold);
  };

  /** The line a saved row says before any restart: what runs nothing, else what reads it. */
  const savedLine = (impact: VaultImpact, plan: VaultRestarts | undefined) =>
    plan === undefined
      ? impactLine(impact)
      : plan.restart.length > 0
        ? restartingWords(plan.restart)
        : (restartedWords([], plan.notRunning, plan.deploying) ??
          (impact.unread ? impactLine(impact) : null));

  /** Writes one value; `held` keeps its row's line for the restarts around it. */
  const writeOne = async (
    scope: VaultScope,
    change: VaultWrite,
    restart: boolean,
  ): Promise<VaultSaved> => {
    const rowKey = vaultRowKey(scope.id, change.key);
    const impact = props.impactOf(scope.ref, change);
    const plan = props.restartsOf?.(scope.ref, [change]);
    setLocal((current) => {
      const refused = new Map(current.refused);
      refused.delete(rowKey);
      return { ...current, sending: new Set(current.sending).add(rowKey), refused };
    });
    let outcome: VaultWriteOutcome;
    try {
      outcome = await props.onWrite(scope.ref, change);
    } catch (cause) {
      outcome = { ok: false, code: null, message: failureWords(cause, null) };
    }
    setLocal((current) => {
      const sending = new Set(current.sending);
      sending.delete(rowKey);
      const refused = new Map(current.refused);
      const settled = new Map(current.settled);
      if (outcome.ok) {
        if (change.kind !== "remove") {
          const at = Date.now();
          const held = restart && plan !== undefined && plan.restart.length > 0;
          settled.set(rowKey, { at, line: savedLine(impact, plan), held });
          setClock(at);
        }
      } else {
        refused.set(
          rowKey,
          refusalWords(outcome.code, scope, change.key, outcome.message, mateName),
        );
      }
      return { sending, refused, settled };
    });
    return outcome.ok ? "written" : outcome.unsure === true ? "unsure" : "refused";
  };

  /** Writes one value with its readers' restarts around it; resolves once it is written. */
  const write = (
    scope: Parameters<typeof writeOne>[0],
    change: Parameters<typeof writeOne>[1],
  ): Promise<boolean> => {
    const plan = props.restartsOf?.(scope.ref, [change]);
    if (plan === undefined || (plan.restart.length === 0 && !tellsHq))
      return writeOne(scope, change, true).then((saved) => saved === "written");
    // Busy from the press: a second save of the row waits for this one's restarts to start.
    const rowKey = vaultRowKey(scope.id, change.key);
    setLocal((current) => ({ ...current, sending: new Set(current.sending).add(rowKey) }));
    return new Promise<boolean>((resolve) => {
      void restartAround(plan, { scope: scope.ref, keys: [change.key] }, async () => {
        const saved = await writeOne(scope, change, true);
        resolve(saved === "written");
        if (saved === "refused") return null;
        const unsure = saved === "unsure" ? { unsure: true as const } : {};
        return change.kind === "remove"
          ? { rowKeys: [], removed: change.key, ...unsure }
          : { rowKeys: [rowKey], removed: null, ...unsure };
      });
    });
  };

  /** Opens a value in place and brings it into view. */
  const reveal = (scope: VaultScope, valueId: string, key: string) => {
    setQuery("");
    setMode({ kind: "list" });
    const rowKey = vaultRowKey(scope.id, valueId);
    if (scope.editable) setOpenRow(rowKey);
    setFlash(rowKey);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector(
          `[data-vault-part="${CSS.escape(scope.id)}"] [data-vault-row="${CSS.escape(key)}"]`,
        )
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  };

  const editing = mode.kind === "text" || mode.kind === "review";
  const shared = view.scopes.find((scope) => scope.kind === "shared");
  const failed = view.status === "failed";
  const noValues = view.scopes.every((scope) => scope.values.length === 0);
  // Until the vault has been read whole, an empty list proves nothing: hold the list's place
  // rather than say there are no values. A read that failed with nothing to show says so instead.
  const nothingShown = shared === undefined || (!view.complete && noValues);
  const reading = !failed && (view.status === "unread" || nothingShown);
  const failedBare = failed && (nothingShown || noValues);
  // Nothing to search or write in until there are values to show.
  const held = reading || failedBare;
  // Read whole and holding nothing: the page says what a value is for, and Add stands there.
  const empty = !held && noValues && mode.kind === "list";

  const add = () => {
    setOpenRow(null);
    setQuery("");
    setMode({ kind: "add" });
  };
  const addPress = (
    <Button
      disabled={held || editing || writable.length === 0}
      onClick={add}
      size="sm"
      variant="secondary"
    >
      <PlusIcon />
      {page ? "Add a value" : "Add"}
    </Button>
  );
  // Each part the viewer can write, as text.
  const moreMenu = (
    <Menu>
      <MenuTrigger
        render={<Button aria-label="More" disabled={held} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end" width="fit">
        {writable.map((scope) => (
          <MenuItem
            disabled={editing}
            key={scope.id}
            onClick={() => {
              setOpenRow(null);
              setQuery("");
              setMode(textMode(scope.id, openVaultText(scope)));
            }}
          >
            <TextIcon />
            {vaultName(scope, mateName)} as text
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
  /** Each part edited as text, from its own heading on a page. */
  const asText = (scope: (typeof writable)[number]) =>
    !page || !scope.editable ? undefined : (
      <Button
        disabled={held || editing}
        onClick={() => {
          setOpenRow(null);
          setQuery("");
          setMode(textMode(scope.id, openVaultText(scope)));
        }}
        size="sm"
        variant="ghost"
      >
        <TextIcon />
        Edit as text
      </Button>
    );
  const valueCount = view.scopes.reduce((count, scope) => count + scope.values.length, 0);
  // A page's head: its own line with *Add a value*, or the press alone where the host draws the line.
  const pageHead =
    props.top !== undefined ? (
      <PageTop
        back={props.top.back}
        name={props.top.name}
        press={writable.length === 0 ? undefined : addPress}
      />
    ) : writable.length === 0 ? null : (
      <span className="flex justify-end">{addPress}</span>
    );
  const pageFind =
    valueCount < FIND_FROM && q === "" ? null : (
      <div className="flex min-w-0">
        <PanelSearch
          disabled={held || editing}
          label="Find a value"
          onValue={setQuery}
          placeholder="Find a value"
          value={query}
        />
      </div>
    );
  const tools = page ? null : (
    <PanelTools>
      <PanelSearch
        disabled={held || editing}
        label="Search"
        onValue={setQuery}
        placeholder="Search values"
        value={query}
      />
      {addPress}
      {moreMenu}
    </PanelTools>
  );

  const noticeLine =
    notice === null ? null : (
      <Text
        className="flex items-center gap-1.5"
        render={<p />}
        variant="remark"
        data-vault-notice
        role="status"
      >
        {notice.held ? <Spinner size="xs" /> : null}
        {notice.line}
      </Text>
    );

  if ((held || empty) && page)
    return (
      <PageBody
        className="@container"
        data-vault-panel={empty ? "empty" : failed ? "failed" : "unread"}
      >
        {pageHead}
        {empty ? (
          <PageRows>
            <PageRow
              lead={
                <LogoTile>
                  <KeyRoundIcon />
                </LogoTile>
              }
              line={`Keys, passwords and settings ${mateName === null ? "your apps" : `your apps and ${mateName}`} read, kept out of the code.`}
              title="No values yet"
            />
          </PageRows>
        ) : failed ? (
          <Failure
            action={
              props.onRetry === undefined ? undefined : (
                <Button onClick={props.onRetry} size="sm" variant="secondary">
                  Try again
                </Button>
              )
            }
            cause="Couldn't read the vault."
            role="alert"
            size="line"
          />
        ) : (
          <Loading count={3} label="Reading the vault" shape="rows" />
        )}
        {noticeLine}
      </PageBody>
    );
  if (held || empty) {
    return (
      <div
        className="@container flex h-full min-h-0 flex-col"
        data-vault-panel={empty ? "empty" : failed ? "failed" : "unread"}
      >
        {empty ? (
          <PanelEmpty
            action={
              writable.length === 0 ? undefined : (
                <span className="flex items-center gap-1.5">
                  {addPress}
                  {moreMenu}
                </span>
              )
            }
            mark={<KeyRoundIcon />}
            title="No values yet"
          >
            {`Keys, passwords and settings ${mateName === null ? "your apps" : `your apps and ${mateName}`} read, kept out of the code.`}
            {notice === null ? null : (
              <span className="block" data-vault-notice role="status">
                {notice.line}
              </span>
            )}
          </PanelEmpty>
        ) : (
          <>
            {tools}
            {failed ? (
              <PanelFailure cause="Couldn't read the vault." onRetry={props.onRetry} />
            ) : (
              <PanelReading label="The vault" underTools />
            )}
          </>
        )}
      </div>
    );
  }

  /** A row's Show where it is offered; every row's without offers. */
  const revealOf = (value: VaultValue) =>
    vaultPresses(props.offerOf, value).reveal ? props.onReveal : undefined;

  const rowOf = (entry: VaultEntry) => {
    const rowKey = vaultRowKey(entry.scope.id, entry.value.id);
    if (!vaultPresses(props.offerOf, entry.value).edit)
      return (
        <VaultManagedRow
          key={rowKey}
          onReveal={revealOf(entry.value)}
          scope={entry.scope}
          summary={props.renderValueSummary?.(entry.scope, entry.value)}
          value={entry.value}
        />
      );
    return (
      <VaultRow
        activity={activityOf(entry.scope, entry.value.key)}
        actor={props.actor}
        flash={flash === rowKey}
        removalOf={(id) => vaultRemoval(view, entry.scope.ref, id)}
        key={rowKey}
        label={entry.label}
        mateName={mateName}
        nowMs={nowMs}
        onRestart={props.onRestart}
        onReveal={revealOf(entry.value)}
        onToggle={() => setOpenRow((current) => (current === rowKey ? null : rowKey))}
        onWrite={(change) => {
          void write(entry.scope, change).then((ok) => {
            if (ok) setOpenRow((current) => (current === rowKey ? null : current));
          });
        }}
        open={openRow === rowKey}
        restarts={restarts}
        scope={entry.scope}
        summary={props.renderValueSummary?.(entry.scope, entry.value)}
        value={entry.value}
      />
    );
  };

  const content = (): ReactNode => {
    const editScope =
      mode.kind === "text" || mode.kind === "review"
        ? view.scopes.find((scope) => scope.id === mode.scopeId)
        : undefined;
    if (mode.kind === "text" && editScope !== undefined) {
      return (
        <Group title={`${vaultName(editScope, mateName)} as text`}>
          <VaultTextEditor
            onCancel={() => setMode({ kind: "list" })}
            onChange={(text) => setMode({ ...mode, text })}
            onReview={() => setMode(reviewMode(editScope, mode))}
            opened={mode.opened}
            scope={editScope}
            text={mode.text}
          />
        </Group>
      );
    }
    // What somebody changed since is read off the vault now, but not while this very edit lands.
    const review =
      mode.kind !== "review" || editScope === undefined
        ? undefined
        : applying
          ? { writes: mode.writes, overtaken: undefined }
          : reviewedWrites(editScope, mode);
    if (
      mode.kind === "review" &&
      editScope !== undefined &&
      review !== undefined &&
      review.writes.length > 0
    ) {
      return (
        <Group count={vaultName(editScope, mateName)} title="Review changes">
          <VaultReview
            applying={applying}
            impactOf={(change) => props.impactOf(editScope.ref, change)}
            removalOf={(id) => vaultRemoval(view, editScope.ref, id)}
            mateName={mateName}
            onApply={(writes) => {
              const applied = { ...mode, writes: review.writes };
              setMode(applied);
              setApplying(true);
              // One restart per service for the whole edit, read before any of it is written.
              const plan = props.restartsOf?.(editScope.ref, writes);
              const writeAll = async () => {
                const written: string[] = [];
                const saved: string[] = [];
                const removed: string[] = [];
                const unsure: Array<(typeof writes)[number]> = [];
                for (const change of writes) {
                  const one = await writeOne(editScope, change, false);
                  if (one === "unsure") unsure.push(change);
                  if (one !== "written") continue;
                  written.push(change.key);
                  if (change.kind === "remove") removed.push(change.key);
                  else saved.push(vaultRowKey(editScope.id, change.key));
                }
                setApplying(false);
                const done = new Set(written);
                const tried = writes.map((change) => change.key);
                // What Zerops did not take stays, with the value typed for it and why.
                setMode(reviewAfter(applied, tried, done) ?? { kind: "list" });
                if (saved.length === 0 && removed.length === 0) {
                  const [only] = unsure;
                  if (only === undefined) return null;
                  // Of several, which one HQ found is not told: each row keeps its own words.
                  const rowKeys =
                    unsure.length === 1 && only.kind !== "remove"
                      ? [vaultRowKey(editScope.id, only.key)]
                      : [];
                  const gone = unsure.length === 1 && only.kind === "remove" ? only.key : null;
                  return { rowKeys, removed: gone, unsure: true as const };
                }
                return {
                  rowKeys: saved,
                  removed: saved.length === 0 ? listWords(removed) : null,
                };
              };
              void (plan === undefined
                ? writeAll()
                : restartAround(
                    plan,
                    { scope: editScope.ref, keys: writes.map((change) => change.key) },
                    writeAll,
                  ));
            }}
            onBack={() => setMode(textMode(editScope.id, mode))}
            overtakenLineOf={(key, removes) => {
              const how = review.overtaken?.get(key);
              if (how === undefined) return undefined;
              const now = editScope.values.find((value) => value.key === key);
              return overtakenLine(removes, how, now?.value ?? null, looksSecret(key));
            }}
            reasonOf={(key) =>
              mode.unsaved.has(key) ? local.refused.get(vaultRowKey(editScope.id, key)) : undefined
            }
            writes={review.writes}
          />
        </Group>
      );
    }

    const { sections, made } = vaultSections(view, q, mateName);
    const sectionOf = (section: VaultSection) => (
      <Group
        action={
          // An app's deploy config names what it reads; the Mate's own vault has none.
          section.scope.kind !== "runtime" || section.scope.hostname === null
            ? asText(section.scope)
            : (props.renderDeployConfig?.(section.scope.hostname) ?? asText(section.scope))
        }
        count={section.words}
        data-vault-part={section.scope.id}
        key={section.scope.id}
        title={
          page ? (
            readersHeading(section.scope, mateName)
          ) : (
            <VaultPartName mateName={mateName} scope={section.scope} />
          )
        }
      >
        <Rows>{section.entries.map(rowOf)}</Rows>
      </Group>
    );
    const needs = vaultNeeds(vaultGroups(view, { kind: "everything" }, ""));
    const notLive = notLiveLine(view.notLive, props.actor === "mate" ? mateName : null, restarts);
    return (
      <>
        {failed ? (
          <Failure
            action={
              props.onRetry === undefined ? undefined : (
                <Button onClick={props.onRetry} size="sm" variant="secondary">
                  Try again
                </Button>
              )
            }
            cause="Couldn't read the vault."
            data-vault-failed=""
            role="alert"
          >
            Below is what it held last.
          </Failure>
        ) : null}
        {mode.kind === "add" ? (
          <VaultAddCard
            busy={[...local.sending].length > 0}
            onAdd={(scope, change) => {
              void write(scope, change).then((ok) => {
                if (ok) setMode({ kind: "list" });
              });
            }}
            mateName={mateName}
            onCancel={() => setMode({ kind: "list" })}
            onPasteEnv={(scope, pasted) =>
              setMode(
                textMode(scope.id, openVaultText(scope, pasteIntoText(vaultToText(scope), pasted))),
              )
            }
            refusal={[...local.refused.values()][0] ?? null}
            scopes={writable}
          />
        ) : null}
        {noticeLine}
        {q === "" && mode.kind === "list" && (!page || writable.length > 0) ? (
          <VaultLines
            actor={props.actor}
            busy={(entry) => activityOf(entry.scope, entry.value.key).kind === "busy"}
            needs={needs}
            notLive={notLive}
            onOpenNotLive={() => {
              if (notLive?.opens === undefined) return;
              const found = notLiveTarget(view, notLive.opens);
              if (found === null || found.valueId === null) return;
              const scope = view.scopes.find((candidate) => candidate.id === found.scopeId);
              const value = scope?.values.find((candidate) => candidate.id === found.valueId);
              if (scope !== undefined && value !== undefined) reveal(scope, value.id, value.key);
            }}
            onOpenUnset={(entry) => reveal(entry.scope, entry.value.id, entry.value.key)}
            onRestart={props.onRestart}
            onWrite={(entry, change) => write(entry.scope, change)}
            restarts={restarts}
          />
        ) : null}
        {sections.filter((section) => section.scope.kind !== "mate").map(sectionOf)}
        {made.length > 0 ? (
          <Group
            count={made.length}
            data-vault-made=""
            title={page ? "Set by your services" : "Services Zerops runs"}
          >
            <Rows>
              {made.map((scope) => {
                const open = openMade.has(scope.id);
                const { kind, words } = serviceWords(scope);
                return (
                  <VaultFold
                    data-vault-app={scope.hostname ?? undefined}
                    head={
                      <Row
                        control={<PanelRowEnd does="unfolds" open={open} />}
                        controlStays
                        holdLine
                        lead={<ServiceKindTile kind={kind} />}
                        line={words}
                        meta={oneOrMany(
                          scope.values.length,
                          "1 value",
                          `${scope.values.length} values`,
                        )}
                        onClick={() =>
                          setOpenMade((current) => {
                            const next = new Set(current);
                            if (!next.delete(scope.id)) next.add(scope.id);
                            return next;
                          })
                        }
                        pressable
                        render={<button aria-expanded={open} type="button" />}
                        title={<Text variant="code">{scope.hostname}</Text>}
                      />
                    }
                    key={scope.id}
                    open={open}
                  >
                    {/* Its values, read only, their marks on its name's edge. */}
                    <div className="ps-11">
                      <List>
                        <VaultManagedRows
                          revealOf={revealOf}
                          renderValueSummary={props.renderValueSummary}
                          scope={scope}
                        />
                      </List>
                    </div>
                  </VaultFold>
                );
              })}
            </Rows>
          </Group>
        ) : null}
        {/* The Mate's own comes last, after everything the apps read. */}
        {sections.filter((section) => section.scope.kind === "mate").map(sectionOf)}
        {sections.length === 0 && made.length === 0 && q !== "" ? (
          <EmptyState size="line">Nothing matches “{q}”.</EmptyState>
        ) : null}
      </>
    );
  };

  if (page)
    return (
      <div className="@container min-w-0" data-vault-panel={view.status} ref={root}>
        <PageBody>
          {pageHead}
          {mode.kind === "list" ? pageFind : null}
          {content()}
        </PageBody>
      </div>
    );
  return (
    <div
      className="@container flex h-full min-h-0 flex-col"
      data-vault-panel={view.status}
      ref={root}
    >
      {tools}
      <PanelPageBody>{content()}</PanelPageBody>
    </div>
  );
}
