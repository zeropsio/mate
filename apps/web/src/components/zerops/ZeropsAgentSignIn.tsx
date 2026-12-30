import { InlineFold } from "~/components/ui/opens";
import { readerReach } from "@t3tools/client-runtime/data/projections/mate";
import { useMateClaim } from "~/zerops/useMateClaim";
import * as DateTime from "effect/DateTime";
import { Atom } from "effect/reactivity";
import { useProjection } from "~/zerops/accountData";
/**
 * The sign-in (`ZeropsAgentSignIn.logic.ts`), one module everywhere: in a Mate's arrival and its
 * empty conversation it stands in the stage's slot; wherever else a sign-in starts — the model
 * picker, the band, the Crew tab's lock, the project panel's coding agents — it sits in a small
 * dialog (`ZeropsAgentSignInDialog`), opened on the agent that was asked for.
 *
 * A tile per agent, its logo and its name, the project's usual one first, all of them shown. Choosing one swaps the tiles for its numbered
 * steps, whose back arrow returns to the tiles. Its login starts that
 * moment so the provider's page is ready by the time it is asked for. *Open
 * Claude* opens it in a new tab at once — a tab opened before the page's address is printed is
 * sent there when it is — and the code the page shows is pasted into the field, which sends it on
 * paste (Claude Code, Antigravity). Codex and Grok show their short code to confirm on the
 * provider's page; Cursor waits for the approval there; all three finish by themselves. Going back
 * stops the login it started. What the login prints stays behind *Show what's
 * happening*, in the theme's own colours.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  acceptedSignInStopped,
  returnsTo,
  zeropsAgentAuthView,
} from "@t3tools/client-runtime/zerops/agentLogin";
import type {
  EnvironmentId,
  TerminalSessionInput,
  ZeropsAgentAuth,
  ZeropsAgentId,
  ZeropsAgentLoginState,
  ZeropsUserId,
} from "@t3tools/contracts";
import { ArrowLeftIcon, ArrowUpRightIcon, RotateCcwIcon } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { mateLoginAsAgentRow } from "@t3tools/client-runtime/zerops/logins";
import { openCodeOffered } from "@t3tools/shared/openCodeKeyProviders";

import { OpenCodeIcon } from "~/components/Icons";
import { OpenCodeProviderKeys } from "../settings/OpenCodeProviderKeys";
import { ZeropsAgentLogo } from "./ZeropsAgentLogo";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Spinner } from "../ui/spinner";
import { StepNumber } from "../ui/step-number";
import { Button, InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { CodeFrame } from "~/components/ui/code-block";
import { CopyLine } from "~/components/ui/copy-line";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { useEnvironment } from "~/state/environments";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { useAgentLogin } from "~/zerops/useAgentLogin";
import { useAgentLoginCancel } from "~/zerops/useAgentLoginCancel";
import { useSignInLeave } from "~/zerops/useSignInLeave";
import { useAgentLoginSubmitCode } from "~/zerops/useAgentLoginSubmitCode";
import { useUsualAgent } from "~/zerops/useUsualAgent";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { appChunk } from "~/lib/appChunks";

import {
  abbreviatedCode,
  agentSignInSteps,
  agentSignInWords,
  cardLogin,
  claimThenSignIn,
  currentAttempt,
  HIDE_WHATS_HAPPENING,
  insertedAtOnce,
  loginRunning,
  REPLACE_SIGN_IN_PRESS,
  replacedSignInLine,
  SHOW_WHATS_HAPPENING,
  signInAgents,
  startsAtOnce,
  signInFoot,
  type AgentSignInSteps,
} from "./ZeropsAgentSignIn.logic";
import { playSwap, popTiles, snapshot, SWAP_GLIDE, type SwapSnapshot } from "./agentSignInSwap";
import { AGENT_SIGN_IN_CARDS } from "@t3tools/client-runtime/zerops/agentSignIn";
import { Separator } from "~/components/ui/separator";

/** Before HQ says, every door is offered and the Mate's gate decides. */
const NO_READER_REACH = Atom.make<ReturnType<typeof readerReach.derive>>({
  said: false,
  doors: { read: true, work: true, administer: true, operate: true },
  conversation: { read: false, write: false, live: false },
});

const TerminalViewport = lazy(
  appChunk(() =>
    import("~/components/ThreadTerminalDrawer").then((module) => ({
      default: module.TerminalViewport,
    })),
  ),
);

const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";

/** An agent as a sign-in shows it: its row, and what a login beyond the defaults calls it. */
export type SignInAgent = Pick<ZeropsAgentAuth, "agentId" | "login"> &
  Partial<Omit<ZeropsAgentAuth, "agentId" | "login">>;

interface AgentSignInViewProps {
  /** The agents offered, in the order offered (`signInAgents`): the project's usual one first. */
  readonly agents: ReadonlyArray<SignInAgent>;
  /** The Mate being signed in; null where the sign-in is not one Mate's. */
  readonly mateName: string | null;
  /** Opened on one agent from the start, with no other to switch to (a dialog asked for it). */
  readonly fixed?: boolean;
  /** What the open card calls its agent: a login beyond the defaults' own name. */
  readonly title?: string | undefined;
  /** The Mate takes a pasted code in a field (`agentLoginCode`). */
  readonly codeField: boolean;
  /** Retained login instructions are inert while their Mate is disconnected. */
  readonly available?: boolean;
  /** The Mate refused the last start pressed here, with its reason where it gave one. */
  readonly refused?: { readonly why: string | undefined } | undefined;
  readonly onStart: (agentId: ZeropsAgentId) => void;
  /** Leave the replacement confirmation without starting a login. */
  readonly onDismiss?: (() => void) | undefined;
  readonly onCancel: (agentId: ZeropsAgentId) => void;
  /** The open card folds: a sign-in still waiting on its Mate's claim does not start. */
  readonly onFold?: (() => void) | undefined;
  readonly cancelling?: ReadonlyMap<ZeropsAgentId, Promise<boolean>>;
  /** Resolves whether the Mate took the code. */
  readonly onSubmitCode: (agentId: ZeropsAgentId, code: string) => Promise<boolean>;
  /** The login's own terminal, for *Show what's happening*; null where there is none to show. */
  readonly terminal: (agentId: ZeropsAgentId, address: TerminalSessionInput) => ReactNode;
  /** Drawn after its place was already on screen: it fades in rather than stand there. */
  readonly arrives?: boolean;
  /** Opens with what the login prints already shown. */
  readonly watching?: boolean;
  /** Who is signing in: a sign-in of their own is said as theirs. */
  readonly viewerSubject?: ZeropsUserId | undefined;
  /** A member's name by their user id, for whose sign-in a login replaces. */
  readonly nameOf?: ((subject: string) => string | undefined) | undefined;
  /**
   * OpenCode's free models and model keys (`OpenCodeProviderKeys`), where the Mate has OpenCode:
   * its card, after the agents', opens them in place. Its free models chosen or a key it runs on
   * sign the Mate in (`mateSignInStanding`).
   */
  readonly openCode?: ReactNode | undefined;
  readonly onAddLogin?: (() => void) | undefined;
}

/** OpenCode's card: it runs on its free models or a model provider's API key, never an account. */
const OPENCODE_CONNECT = "Connect OpenCode";

const OPENCODE = "opencode" as const;

/** What a tile stands for: a coding agent with an account, or OpenCode, which asks for keys. */
type OfferedAgent = ZeropsAgentId | typeof OPENCODE;

/** A card's opening, or its press again: its login as it stood there, an earlier attempt's. */
interface SignInOpening {
  readonly before: AgentSignInViewProps["agents"][number]["login"];
}

/** The tiles, or in their place the steps of the one chosen. */
export function AgentSignInView(props: AgentSignInViewProps) {
  const { fixed = false, viewerSubject } = props;
  const [left, setLeft] = useState<
    Partial<Record<ZeropsAgentId, ZeropsAgentLoginState["startedAt"]>>
  >({});
  const agents = props.agents.map((agent) => {
    const { agentId } = agent;
    const card = cardLogin(agent.login, viewerSubject, left[agentId]);
    const login = card.login;
    if (
      login &&
      props.cancelling?.has(agentId) &&
      (loginRunning(login) || login.phase === "cancelled")
    ) {
      setLeft((previous) => ({ ...previous, [agentId]: login.startedAt }));
      return { ...agent, ...card, login: undefined };
    }
    return { ...agent, ...card };
  });
  const [chosen, setChosen] = useState<ZeropsAgentId | null>(() =>
    fixed ? (agents[0]?.agentId ?? null) : null,
  );
  const openAgent = agents.find((agent) => agent.agentId === chosen);
  const open = openAgent?.agentId ?? null;
  // The open card's opening: an outcome left from an attempt before it is not its own.
  const [opening, setOpening] = useState<SignInOpening | null>(() =>
    fixed ? { before: openAgent?.login } : null,
  );
  const [keysOpen, setKeysOpen] = useState(false);
  // Choosing a card normally starts its login. A card with a credential asks before replacing it.
  const [waitsForPress, setWaitsForPress] = useState(() => {
    const opened = agents.find((agent) => agent.agentId === chosen);
    return (
      fixed &&
      opened !== undefined &&
      !loginRunning(opened.login) &&
      (!startsAtOnce(opened) || props.onAddLogin !== undefined)
    );
  });
  // A sign-in the person comes back to opens its card as if they had chosen it, its outcome too.
  const back = open === null && !keysOpen ? returnsTo(agents, viewerSubject) : null;
  if (back !== null) {
    setChosen(back);
    setWaitsForPress(false);
    setOpening({ before: undefined });
  }

  // Folds the open card: a login it started stops, so another can start, and a failed one is put
  // away, so it does not open again on return.
  const fold = () => {
    const login = openAgent?.login;
    if (openAgent && login && (loginRunning(login) || login.phase === "failed")) {
      setLeft({ ...left, [openAgent.agentId]: login.startedAt });
      props.onCancel(openAgent.agentId);
    } else {
      props.onFold?.();
    }
    setChosen(null);
    setOpening(null);
    setKeysOpen(false);
  };
  const choose = (agentId: ZeropsAgentId) => {
    if (openAgent !== undefined && openAgent.agentId !== agentId && loginRunning(openAgent.login))
      props.onCancel(openAgent.agentId);
    const agent = agents.find((item) => item.agentId === agentId);
    const replaces = agent !== undefined && !startsAtOnce(agent) && !loginRunning(agent.login);
    setKeysOpen(false);
    setChosen(agentId);
    setOpening({ before: agent?.login });
    setWaitsForPress(replaces);
    if (!replaces && !loginRunning(agent?.login) && props.available !== false)
      props.onStart(agentId);
  };

  const started = useRef(fixed && loginRunning(openAgent?.login));
  useEffect(() => {
    if (!fixed || waitsForPress || started.current || chosen === null || props.available === false)
      return;
    started.current = true;
    props.onStart(chosen);
  }, [chosen, fixed, props, waitsForPress]);

  const options: ReadonlyArray<OfferedAgent> = [
    ...agents.map((agent) => agent.agentId),
    ...(props.openCode === undefined ? [] : [OPENCODE]),
  ];
  const opened = keysOpen && props.openCode !== undefined ? OPENCODE : open;
  // Back to the tiles; a dialog opened on one agent has none.
  const onBack = fixed ? undefined : fold;
  function renderOpen(option: OfferedAgent) {
    if (option === OPENCODE)
      return (
        <div className={OPEN_CLASS} data-agent-id={OPENCODE}>
          <div className={OPEN_HEAD_CLASS} data-swap-lines>
            <BackToTiles onBack={onBack} />
            <LogoTile data-agent-logo={OPENCODE} data-swap-logo size="lg">
              <OpenCodeIcon />
            </LogoTile>
            <span className={OPEN_TITLE_CLASS}>{OPENCODE_CONNECT}</span>
          </div>
          <Separator />
          <div className={OPEN_BODY_CLASS} data-swap-lines>
            {props.openCode}
          </div>
        </div>
      );
    if (openAgent === undefined || option !== openAgent.agentId) return null;
    const waiting = waitsForPress && chosen === openAgent.agentId;
    const replacing = !startsAtOnce(openAgent);
    return (
      <OpenCard
        {...props}
        agent={openAgent}
        onBack={onBack}
        opening={opening}
        replace={
          !waiting
            ? null
            : replacing
              ? replacedSignInLine({
                  agentId: openAgent.agentId,
                  authorizedBy: openAgent.authorizedBy,
                  viewerSubject: props.viewerSubject,
                  nameOf: props.nameOf ?? NO_NAMES,
                })
              : "Choose how to sign in."
        }
        replacing={replacing}
        onDismiss={props.onDismiss ?? fold}
        onReplace={() => {
          setWaitsForPress(false);
          started.current = true;
          setOpening({ before: openAgent.login });
          props.onStart(openAgent.agentId);
        }}
        onRetry={() => choose(openAgent.agentId)}
      />
    );
  }
  function renderTile(option: OfferedAgent) {
    return option === OPENCODE ? (
      <AgentTile
        disabled={props.available === false}
        logo={<OpenCodeIcon aria-hidden="true" />}
        name="OpenCode"
        onChoose={() => setKeysOpen(true)}
        option={option}
      />
    ) : (
      <AgentTile
        disabled={props.available === false}
        logo={<ZeropsAgentLogo agentId={option} />}
        name={AGENT_SIGN_IN_CARDS[option].name}
        onChoose={() => choose(option)}
        option={option}
      />
    );
  }

  return (
    <div
      // A card of its own in the stage's slot: its words start on their line, never the stage's
      // centred text (the owner, 2026-10-13: "once again misaligned").
      className="@container relative mx-auto flex w-full max-w-178 flex-col items-center text-start data-arrives:animate-zerops-appear"
      inert={props.available === false}
      aria-disabled={props.available === false || undefined}
      data-arrives={props.arrives === true ? "" : undefined}
      data-open={opened ?? undefined}
      data-zerops-surface="agent-sign-in"
    >
      {fixed ? (
        <div className="flex w-full flex-col">{opened === null ? null : renderOpen(opened)}</div>
      ) : (
        <TilesOrSteps opened={opened}>
          {opened === null ? (
            <ul aria-label="Coding agents" className="flex flex-wrap justify-center gap-2">
              {options.map((option) => (
                <li className="flex" key={option}>
                  {renderTile(option)}
                </li>
              ))}
            </ul>
          ) : (
            <div className="mx-auto w-full max-w-136">{renderOpen(opened)}</div>
          )}
        </TilesOrSteps>
      )}
    </div>
  );
}

/** The sign-in's cards, to the owner's design (2026-11-23): on the raised ground, ringed. */
const CARD_GROUND_CLASS = "rounded-card bg-surface-raised ring-1 ring-border";

/**
 * A tile: its logo and its name. It lifts under the pointer and gives under a press. Three fit a
 * phone's row, five a computer's.
 */
const TILE_CLASS = `${CARD_GROUND_CLASS} flex w-26 flex-col items-center px-1 pt-5.5 pb-4.5 text-center transition-[box-shadow,scale] duration-150 ease-out-strong group-hover/tile:shadow-(--zerops-shadow-card) group-hover/tile:ring-foreground/16 group-active/tile:scale-[0.985] motion-reduce:transition-none @[40rem]:w-30`;

function AgentTile({
  option,
  name,
  logo,
  disabled,
  onChoose,
}: {
  readonly option: string;
  readonly name: string;
  readonly logo: ReactNode;
  readonly disabled: boolean;
  readonly onChoose: () => void;
}) {
  return (
    <Button className="group/tile" disabled={disabled} onClick={onChoose} variant="bare">
      <span className={TILE_CLASS} data-agent-id={option}>
        <span
          className="flex size-9 items-center justify-center text-foreground [&_svg]:size-9"
          data-swap-logo
        >
          {logo}
        </span>
        <Text className="mt-3" variant="heading">
          {name}
        </Text>
      </span>
    </Button>
  );
}

/**
 * The tiles and the chosen one's steps, one in the other's place (`agentSignInSwap.ts`): the room
 * glides to the height of what it shows, and focus follows the press into the steps and back to
 * the tile it came from.
 */
function TilesOrSteps({
  opened,
  children,
}: {
  readonly opened: string | null;
  readonly children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const before = useRef<SwapSnapshot | null>(null);
  const shown = useRef(opened);
  useStepGlide(box, opened ?? "tiles", SWAP_GLIDE);
  useLayoutEffect(() => {
    if (shown.current === null && live.current !== null) popTiles(live.current);
  }, []);
  useLayoutEffect(() => {
    const last = shown.current;
    shown.current = opened;
    if (last === opened || box.current === null || live.current === null) return;
    const agent = opened ?? last;
    if (layer.current !== null && before.current !== null && agent !== null)
      playSwap({
        agent,
        before: before.current,
        box: box.current,
        layer: layer.current,
        live: live.current,
        opens: opened !== null,
      });
    before.current = null;
    const target = opened === null ? `[data-agent-id="${last}"]` : "[data-sign-in-back]";
    live.current
      .querySelector(target)
      ?.closest<HTMLElement>("button")
      ?.focus({ preventScroll: true });
  }, [opened]);
  return (
    // The hairline of room keeps the cards' rings inside what a glide clips.
    <div
      className="relative w-full p-px [overflow-clip-margin:12px]"
      onClickCapture={() => {
        if (box.current !== null && live.current !== null && layer.current !== null)
          before.current = snapshot(box.current, live.current, layer.current);
      }}
      ref={box}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 isolate"
        data-swap-layer
        inert
        ref={layer}
      />
      <div className="relative" ref={live}>
        {children}
      </div>
    </div>
  );
}

/** An open card: its logo and title over a rule, its steps, its foot. */
const OPEN_CLASS = `${CARD_GROUND_CLASS} overflow-hidden`;
const OPEN_HEAD_CLASS = "flex items-center gap-3 py-2.5 ps-2.5 pe-3";
const OPEN_TITLE_CLASS = "min-w-0 flex-1 text-emphasis leading-5 font-semibold text-foreground";
const OPEN_BODY_CLASS = "flex flex-col gap-3.5 px-4 pt-4 pb-4.5";

/**
 * A step: its number, its words, and under the words what it asks for (a press, a field). The
 * press stands under the words (`STEP_PRESS_CLASS`), and stays there once its page is open.
 */
const STEP_CLASS = "grid grid-cols-[24px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-body";
const STEP_PRESS_CLASS = "col-start-2 justify-self-start";
const STEP_WORDS_CLASS = "text-body text-foreground";
const STEP_FIELD_CLASS = "col-[2/-1]";
const STEP_HINT_CLASS = "col-[2/-1] flex items-center gap-1.5 text-caption text-muted-foreground";

function AgentLogoTile({ agentId }: { agentId: ZeropsAgentId }) {
  return (
    <LogoTile data-agent-logo={agentId} data-swap-logo size="lg">
      <ZeropsAgentLogo agentId={agentId} />
    </LogoTile>
  );
}

function BackToTiles({ onBack }: { readonly onBack: (() => void) | undefined }) {
  return onBack === undefined ? null : (
    <Button
      aria-label="All coding agents"
      className="-me-1.5"
      data-sign-in-back
      onClick={onBack}
      size="icon-sm"
      type="button"
      variant="ghost-muted"
    >
      <ArrowLeftIcon aria-hidden="true" />
    </Button>
  );
}

function OpenCard({
  agent,
  mateName,
  title,
  codeField,
  available = true,
  refused,
  opening,
  replace,
  replacing,
  onAddLogin,
  onBack,
  onReplace,
  onDismiss,
  onRetry,
  onSubmitCode,
  terminal,
  watching: watchingFirst = false,
}: AgentSignInViewProps & {
  readonly agent: SignInAgent & { readonly anotherRunning: boolean };
  /** Back to the tiles; absent where it is the only one. */
  readonly onBack: (() => void) | undefined;
  readonly opening: SignInOpening | null;
  /** What signing in replaces, while the login waits for the person's press; null once it does not. */
  readonly replace: string | null;
  readonly replacing: boolean;
  readonly onReplace: () => void;
  readonly onRetry: () => void;
}) {
  const agentId = agent.agentId;
  const attempt = currentAttempt(agent.login, opening);
  // The opening whose attempt was seen: once the Mate holds it no longer, that sign-in is over.
  const [seen, setSeen] = useState<SignInOpening | null>(null);
  if (attempt !== undefined && opening !== null && seen !== opening) setSeen(opening);
  const over =
    refused ??
    (opening !== null && seen === opening
      ? { why: undefined, replaced: agent.anotherRunning }
      : undefined);
  const [openedFor, setOpenedFor] = useState<SignInOpening | null | undefined>(undefined);
  const [sentTo, setSentTo] = useState<
    { readonly code: string; readonly attempt: number } | undefined
  >(undefined);
  const [sendFailed, setSendFailed] = useState(false);
  const [watching, setWatching] = useState(watchingFirst);
  // The attempt this card opened its page for: a new attempt opens it afresh.
  const opened = openedFor === opening;
  const steps = agentSignInSteps({
    agentId,
    login: attempt,
    over,
    stopped: acceptedSignInStopped(agent),
    opened,
    codeField,
    sent: sentTo,
  });
  // The code this card sent, while the attempt it went to is the one shown.
  const sent =
    steps.kind === "steps" && steps.second.kind === "checking" ? steps.second.code : undefined;
  const words = agentSignInWords(agentId, mateName);
  const body = useRef<HTMLDivElement>(null);
  useStepGlide(
    body,
    replace !== null
      ? "replace"
      : steps.kind === "steps"
        ? `${steps.page.state}:${steps.second.kind}${sendFailed ? ":unsent" : ""}`
        : steps.kind,
  );

  // Once its address is printed the page opens by itself where it may (`opensByItself`), while
  // the press that opened this card still lets the browser open a tab (its user activation, a few
  // seconds); past that the press waits in the card. Tried once per address, so a page the person
  // closed is not opened again.
  const readyUrl =
    steps.kind === "steps" && steps.page.state === "ready" && steps.page.opensByItself
      ? steps.page.url
      : null;
  const triedUrl = useRef<string | null>(null);
  useEffect(() => {
    if (readyUrl === null || !available || triedUrl.current === readyUrl) return;
    triedUrl.current = readyUrl;
    if (navigator.userActivation?.isActive !== true) return;
    const tab = window.open("", "_blank");
    if (tab === null) return;
    tab.opener = null;
    tab.location.href = readyUrl;
    setOpenedFor(opening);
  }, [readyUrl, available, opening]);

  const retry = () => {
    setSentTo(undefined);
    onRetry();
  };

  const openPage = (event: MouseEvent) => {
    if (!available) {
      event.preventDefault();
      return;
    }
    setOpenedFor(opening);
  };

  const submit = (code: string) => {
    const trimmed = code.trim();
    if (!available || trimmed.length === 0 || sent !== undefined) return;
    if (attempt === undefined) return;
    setSentTo({ code: trimmed, attempt: DateTime.toEpochMillis(attempt.startedAt) });
    setSendFailed(false);
    void onSubmitCode(agentId, trimmed).then((accepted) => {
      if (accepted) return;
      setSentTo(undefined);
      setSendFailed(true);
    });
  };

  const terminalAddress = attempt?.terminal;
  const showTerminal =
    terminalAddress !== undefined &&
    (watching || (steps.kind === "steps" && steps.second.kind === "terminal"));
  return (
    <div
      className={OPEN_CLASS}
      data-agent-id={agentId}
      data-sign-in={
        steps.kind === "steps"
          ? steps.second.kind === "checking"
            ? "checking"
            : "steps"
          : steps.kind
      }
    >
      <div className={OPEN_HEAD_CLASS} data-swap-lines>
        <BackToTiles onBack={onBack} />
        <AgentLogoTile agentId={agentId} />
        <span className={OPEN_TITLE_CLASS}>{title ?? words.connect}</span>
      </div>
      <Separator />
      <div aria-live="polite" className={OPEN_BODY_CLASS} data-swap-lines ref={body}>
        {replace === null ? (
          <OpenCardSteps
            disabled={!available}
            agentId={agentId}
            onOpenPage={openPage}
            onRetry={retry}
            onSubmit={submit}
            sendFailed={sendFailed}
            steps={steps}
            words={words}
          />
        ) : (
          <div className={STEP_CLASS} data-sign-in-step="replace">
            <span />
            <span className={STEP_WORDS_CLASS}>{replace}</span>
            <div className={cn(STEP_PRESS_CLASS, "flex flex-wrap gap-2")}>
              <Button
                data-sign-in-replace-cancel
                autoFocus
                variant="secondary"
                onClick={onDismiss}
                size="sm"
              >
                Cancel
              </Button>
              {onAddLogin && (
                <Button disabled={!available} onClick={onAddLogin} size="sm" variant="ghost">
                  Add another login…
                </Button>
              )}
              <Button
                data-sign-in-replace={replacing || undefined}
                disabled={!available}
                onClick={onReplace}
                size="sm"
              >
                {replacing ? REPLACE_SIGN_IN_PRESS : "Sign in"}
              </Button>
            </div>
          </div>
        )}
      </div>
      {/* The open card's foot over a rule, in the list as in a dialog: whose account it runs on,
          and *Show what's happening*, for a sign-in that seems stuck. */}
      <Separator />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2.5 text-body leading-4.5 text-muted-foreground">
        <span>{signInFoot(mateName)}</span>
        {attempt === undefined ||
        (steps.kind === "steps" && steps.second.kind === "terminal") ? null : (
          <InlineFold
            aria-expanded={watching}
            data-sign-in-watch
            onClick={() => setWatching((value) => !value)}
          >
            {watching ? HIDE_WHATS_HAPPENING : SHOW_WHATS_HAPPENING}
          </InlineFold>
        )}
      </div>
      {/* What the login prints, as the foot's details: *Show what's happening* unfolds it under
          itself in 260 ms, 128 px tall, scrolling, its lines never broken mid-word, in the theme's
          own colours (the terminal reads them here). */}
      <div
        className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-260 ease-out-strong data-open:grid-rows-[1fr] motion-reduce:transition-none"
        data-open={showTerminal ? "" : undefined}
      >
        <div className="min-h-0 overflow-hidden">
          {/* The address the login printed, whole to copy, as the terminal's own lines may wrap it. */}
          {steps.kind === "steps" && steps.page.state !== "preparing" ? (
            <CopyLine
              className="mx-3.5 mb-2"
              data-sign-in-address=""
              label="the sign-in address"
              value={steps.page.url}
            />
          ) : null}
          {terminalAddress === undefined ? null : (
            <CodeFrame className="mx-3.5 mb-3.5 h-32" data-arrival-terminal>
              <div className="size-full [--terminal-background:var(--color-code)] [--terminal-cursor:var(--color-code-foreground)] [--terminal-foreground:var(--color-code-foreground)] [--terminal-selection-background:color-mix(in_oklab,var(--color-code-foreground)_20%,transparent)]">
                {showTerminal ? terminal(agentId, terminalAddress) : null}
              </div>
            </CodeFrame>
          )}
        </div>
      </div>
    </div>
  );
}

/** How the open card's body reaches a step's height. */
const STEP_GLIDE = { duration: 240, easing: EASE_OUT_STRONG } as const;

/**
 * The open card's body glides to each step's height instead of jumping, so a dialog, centred,
 * re-centres smoothly and the arrival's slot grows with it. A glide still running is taken up
 * where it stands; what grows is clipped only while it glides. Heights are layout heights, never
 * drawn ones: read while the dialog scales open, a drawn height is short, and the next step would
 * glide up from it.
 */
function useStepGlide(
  body: RefObject<HTMLDivElement | null>,
  step: string,
  { duration, easing }: { readonly duration: number; readonly easing: string } = STEP_GLIDE,
) {
  const settled = useRef<number | null>(null);
  const shown = useRef(step);
  useLayoutEffect(() => {
    const node = body.current;
    if (node === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (node.getAnimations().length === 0) settled.current = node.offsetHeight;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [body]);
  useLayoutEffect(() => {
    const node = body.current;
    const before = shown.current;
    shown.current = step;
    if (node === null || before === step) return;
    const running = node.getAnimations();
    const from = running.length > 0 ? node.offsetHeight : settled.current;
    for (const glide of running) glide.cancel();
    const to = node.offsetHeight;
    settled.current = to;
    if (from === null || Math.abs(from - to) < 1 || prefersReducedMotion()) return;
    node.animate(
      [
        { height: `${from}px`, overflow: "clip" },
        { height: `${to}px`, overflow: "clip" },
      ],
      { duration, easing },
    );
  }, [body, duration, easing, step]);
}

function OpenCardSteps({
  disabled,
  agentId,
  steps,
  words,
  sendFailed,
  onOpenPage,
  onSubmit,
  onRetry,
}: {
  readonly disabled: boolean;
  readonly agentId: ZeropsAgentId;
  readonly steps: AgentSignInSteps;
  readonly words: ReturnType<typeof agentSignInWords>;
  readonly sendFailed: boolean;
  readonly onOpenPage: (event: MouseEvent) => void;
  readonly onSubmit: (code: string) => void;
  readonly onRetry: () => void;
}) {
  if (steps.kind === "signed-in") {
    return (
      <div className={STEP_CLASS} data-sign-in-outcome="signed-in">
        <StepNumber n={1} state="done" />
        <span className={STEP_WORDS_CLASS}>{words.signedIn}</span>
      </div>
    );
  }
  if (steps.kind === "failed" && steps.code !== undefined) {
    // Claude's code was checked and refused: the code as it was sent, the reason under it.
    return (
      <div className={STEP_CLASS} data-sign-in-outcome="failed" data-sign-in-step="code">
        <StepNumber n={2} state="failed" />
        <span className={STEP_WORDS_CLASS}>{words.paste}</span>
        <span className={STEP_FIELD_CLASS}>
          <InputGroup>
            <InputGroupInput
              aria-invalid
              aria-label={words.paste}
              font="mono"
              readOnly
              size="xl"
              value={abbreviatedCode(steps.code)}
            />
          </InputGroup>
        </span>
        <span className={cn(STEP_HINT_CLASS, "text-status-failed-text")} role="alert">
          {steps.why}{" "}
          <InlineButton disabled={disabled} onClick={onRetry}>
            {words.tryAgain}
          </InlineButton>
        </span>
      </div>
    );
  }
  if (steps.kind === "failed") {
    return (
      <div className={STEP_CLASS} data-sign-in-outcome="failed">
        <StepNumber n={1} state="failed" />
        <span className={STEP_WORDS_CLASS} role="alert">
          {steps.why}
        </span>
        <Button
          className={STEP_PRESS_CLASS}
          disabled={disabled}
          onClick={onRetry}
          size="sm"
          variant="secondary"
        >
          <RotateCcwIcon aria-hidden="true" />
          {words.tryAgain}
        </Button>
      </div>
    );
  }
  const { page, pageDone, second } = steps;
  const pageOpened = page.state === "opened";
  return (
    <>
      <div className={STEP_CLASS} data-sign-in-step="page">
        <StepNumber n={1} state={pageDone ? "done" : "todo"} />
        {/* Until its address is printed the step says what is happening, in its own words' place,
            and the press stands where it will, waiting: once the address is there only the words
            and the press's end change, and nothing moves. */}
        <span
          className={pageDone ? "text-body text-muted-foreground" : STEP_WORDS_CLASS}
          role={page.state === "preparing" ? "status" : undefined}
        >
          {pageOpened ? words.opened : page.state === "preparing" ? words.preparing : words.open}
        </span>
        {pageOpened ? (
          // Opened, the press stays as it was: it opens the page again.
          <Button
            className={STEP_PRESS_CLASS}
            render={<a href={page.url} rel="noopener noreferrer" target="_blank" />}
            size="sm"
          >
            {words.openPress}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        ) : page.state === "preparing" ? (
          <Button className={STEP_PRESS_CLASS} data-sign-in-open={agentId} disabled size="sm">
            {words.openPress}
            <Spinner aria-hidden="true" />
          </Button>
        ) : (
          <Button
            className={STEP_PRESS_CLASS}
            disabled={disabled}
            data-sign-in-open={agentId}
            onClick={onOpenPage}
            render={<a href={page.url} rel="noopener noreferrer" target="_blank" />}
            size="sm"
          >
            {words.openPress}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      {second.kind === "type" ? (
        <TypeCodeStep code={second.code} waiting={pageOpened} words={words} />
      ) : second.kind === "approve" ? (
        <ApproveStep waiting={pageOpened} words={words} />
      ) : (
        <PasteCodeStep
          disabled={disabled}
          checking={second.kind === "checking" ? (second.code ?? "") : null}
          focus={pageOpened}
          onSubmit={onSubmit}
          sendFailed={sendFailed}
          terminal={second.kind === "terminal"}
          words={words}
        />
      )}
    </>
  );
}

function PasteCodeStep({
  disabled,
  checking,
  terminal,
  focus,
  sendFailed,
  words,
  onSubmit,
}: {
  readonly disabled: boolean;
  /** The code being checked, as sent; null while there is none. */
  readonly checking: string | null;
  readonly terminal: boolean;
  readonly focus: boolean;
  readonly sendFailed: boolean;
  readonly words: ReturnType<typeof agentSignInWords>;
  readonly onSubmit: (code: string) => void;
}) {
  const [value, setValue] = useState("");
  const field = useRef<HTMLInputElement>(null);
  // The field takes focus when the person comes back from the opened page with its code, so a
  // paste lands in it; never before, when a focused field asks for a code they cannot have yet.
  useEffect(() => {
    if (disabled || !focus || checking !== null) return;
    const onReturn = () => field.current?.focus();
    window.addEventListener("focus", onReturn, { once: true });
    return () => window.removeEventListener("focus", onReturn);
  }, [checking, disabled, focus]);
  return (
    <div className={STEP_CLASS} data-sign-in-step="code">
      <StepNumber n={2} />
      <span className={STEP_WORDS_CLASS}>{terminal ? words.terminal : words.paste}</span>
      {terminal ? null : (
        <span className={STEP_FIELD_CLASS}>
          {checking === null ? (
            <Input
              disabled={disabled}
              aria-label={words.paste}
              autoComplete="one-time-code"
              data-sign-in-code
              nativeInput
              onChange={(event) => {
                const entered = event.currentTarget.value;
                setValue(entered);
                if (insertedAtOnce(value, entered)) onSubmit(entered);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") onSubmit(value);
              }}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData("text").trim();
                if (pasted.length === 0) return;
                event.preventDefault();
                setValue(pasted);
                onSubmit(pasted);
              }}
              placeholder={words.pastePlaceholder}
              ref={field}
              size="xl"
              spellCheck={false}
              value={value}
            />
          ) : (
            // Claude's code while it is checked: the field itself, read only, the code's ends in
            // mono, and the check at its end; the field's own height, so nothing under it moves.
            <InputGroup data-sign-in-checking>
              <InputGroupInput
                aria-label={words.paste}
                font="mono"
                readOnly
                size="xl"
                value={abbreviatedCode(checking)}
              />
              <InputGroupAddon align="inline-end">
                <Spinner aria-hidden="true" size="sm" tone="muted" />
                <Text className="whitespace-nowrap" variant="description">
                  {words.checking}
                </Text>
              </InputGroupAddon>
            </InputGroup>
          )}
        </span>
      )}
      {terminal ? null : sendFailed ? (
        <span className={cn(STEP_HINT_CLASS, "text-status-failed-text")}>
          The code didn't reach the sign-in. Paste it again.
        </span>
      ) : (
        // What happens then, as the third step.
        <span className="col-[1/-1] mt-1 grid grid-cols-[24px_minmax(0,1fr)] items-center gap-x-3">
          <StepNumber n={3} />
          <span className={STEP_WORDS_CLASS}>{words.pasteHint}</span>
        </span>
      )}
    </div>
  );
}

/**
 * A code to type on the provider's page (Codex, Grok): the code with Copy at its end, standing in
 * its own room while the login has not printed it yet. The waiting shows once the page is open.
 */
function TypeCodeStep({
  code,
  waiting,
  words,
}: {
  readonly code: string | undefined;
  readonly waiting: boolean;
  readonly words: ReturnType<typeof agentSignInWords>;
}) {
  return (
    <div className={STEP_CLASS} data-sign-in-step="code">
      <StepNumber n={2} />
      <span className={STEP_WORDS_CLASS}>{words.type}</span>
      <CopyLine
        className={STEP_FIELD_CLASS}
        data-sign-in-device-code
        label="the code"
        size="lg"
        value={code ?? null}
      />
      <span className={STEP_HINT_CLASS}>
        {waiting ? <Spinner aria-hidden="true" size="sm" tone="muted" /> : null}
        {words.typeHint}
      </span>
    </div>
  );
}

/**
 * An approval the agent waits for (Cursor): nothing to type, only the page to finish on. The
 * waiting shows once the page is open; before that the step only says what comes.
 */
function ApproveStep({
  waiting,
  words,
}: {
  readonly waiting: boolean;
  readonly words: ReturnType<typeof agentSignInWords>;
}) {
  return (
    <div className={STEP_CLASS} data-sign-in-step="approve">
      <StepNumber n={2} />
      <span className={STEP_WORDS_CLASS}>{words.approve}</span>
      <span className={STEP_HINT_CLASS}>
        {waiting ? <Spinner aria-hidden="true" size="sm" tone="muted" /> : null}
        {words.approveHint}
      </span>
    </div>
  );
}

// ── Connected ────────────────────────────────────────────────────────────────────────────────

/** A login beyond the agents' own (crew mode's *Runs on*): its own id and name. */
interface SignInLogin {
  readonly id: string;
  readonly agentId: ZeropsAgentId;
  readonly title: string;
  readonly login: ZeropsAgentLoginState | undefined;
}

/**
 * The sign-in of one Mate's agents, as its environment reads them: the login started, cancelled
 * and handed its code through the Mate (`useAgentLogin`), its terminal attached on request.
 */
export function ZeropsAgentSignIn({
  environmentId,
  mateName,
  agentId = null,
  login = null,
  onDismiss,
  onAddLogin,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly mateName: string | null;
  /** Opened on this agent, with no other offered. */
  readonly agentId?: ZeropsAgentId | null;
  /** Opened on a login beyond the agents' own. */
  readonly login?: SignInLogin | null;
  readonly onDismiss?: (() => void) | undefined;
  readonly onAddLogin?: (() => void) | undefined;
}) {
  const auth = useZeropsAgentAuth(environmentId);
  const snapshot = zeropsAgentAuthView(auth).snapshot;
  const project = useZeropsEnvironmentProject(environmentId);
  const usual = useUsualAgent(project?.projectId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  // Whose sign-in a dialog's login replaces, by name: read only where it is somebody else's.
  const nameOf = useHqPersonNames(project?.orgId);
  const start = useAgentLogin(environmentId);
  const cancel = useAgentLoginCancel(environmentId);
  const submitCode = useAgentLoginSubmitCode(environmentId);
  const environment = useEnvironment(environmentId);
  const available =
    environment?.connection.phase === "connected" &&
    auth?.state === "known" &&
    auth.freshness.kind === "live";
  const codeField = environment?.serverConfig?.environment?.capabilities.agentLoginCode === true;
  const reach = useProjection(
    readerReach,
    project == null ? null : { orgId: project.orgId, projectId: project.projectId },
    NO_READER_REACH,
  );
  // Offered until HQ says the reader does not operate this Mate (`readerReach`); its gate decides.
  const keysReadOnly = reach.said && !reach.doors.operate;
  // Offered at once, not after OpenCode's first check (`openCodeOffered`).
  const hasOpenCode = openCodeOffered(environment?.serverConfig?.providers);
  const loginId = login?.id;
  // It waited for the project's order: its cards arrive rather than stand there.
  const waited = useRef(!usual.settled);
  // A Mate that names no owner is claimed at the press, before its sign-in (`claimThenSignIn`).
  const claim = useMateClaim(project);
  const [refused, setRefused] = useState<{ readonly why: string | undefined } | undefined>();
  // The press waiting on the claim; a fold, a cancel or a closed card clears it.
  type Press = { agentId: ZeropsAgentId; starting?: ReturnType<typeof start> };
  const pressed = useRef<Press | null>(null);
  const [cancelling, setCancelling] = useState(() => new Map<ZeropsAgentId, Promise<boolean>>());
  const stopPress = useCallback(
    (id?: ZeropsAgentId) => {
      const press = pressed.current;
      pressed.current = null;
      setRefused(undefined);
      const agent = id ?? press?.agentId;
      if (agent === undefined || (id === undefined && !press?.starting)) return;
      const stopping =
        press?.agentId === agent && press.starting
          ? press.starting.then((outcome) => outcome !== null || cancel(agent, loginId))
          : cancel(agent, loginId);
      setCancelling((pending) => new Map(pending).set(agent, stopping));
      void stopping.then(() => {
        setCancelling((pending) => {
          if (pending.get(agent) !== stopping) return pending;
          const remaining = new Map(pending);
          remaining.delete(agent);
          return remaining;
        });
      });
    },
    [cancel, loginId],
  );
  useEffect(
    () => () => {
      pressed.current = null;
    },
    [],
  );
  const onStart = useCallback(
    (id: ZeropsAgentId) => {
      if (!available) return;
      const press: Press = { agentId: id };
      pressed.current = press;
      setRefused(undefined);
      void claimThenSignIn({
        claim,
        wanted: () => pressed.current === press,
        cancelling: cancelling.get(id),
        onCancelFailure: () => setRefused({ why: undefined }),
        start: () => {
          press.starting = start(id, loginId);
          void press.starting.then((outcome) => {
            delete press.starting;
            if (outcome !== null && pressed.current === press) setRefused(outcome);
          });
        },
      });
    },
    [available, cancelling, claim, loginId, start],
  );
  const onSubmitCode = useCallback(
    (id: ZeropsAgentId, code: string) =>
      available ? submitCode(id, code, loginId) : Promise.resolve(false),
    [available, loginId, submitCode],
  );
  const terminal = useCallback(
    (id: ZeropsAgentId, address: TerminalSessionInput) =>
      environmentId === null ? null : (
        <SignInTerminal agentId={id} environmentId={environmentId} terminal={address} />
      ),
    [environmentId],
  );
  if (snapshot === null && login === null) return null;
  const loginRow = snapshot?.logins?.find((row) => row.id === login?.id);
  const agents: ReadonlyArray<SignInAgent> =
    login !== null
      ? loginRow === undefined
        ? []
        : [mateLoginAsAgentRow(loginRow)]
      : agentId !== null
        ? (snapshot?.agents ?? []).filter((agent) => agent.agentId === agentId)
        : signInAgents(snapshot?.agents ?? [], usual.usual);
  if (agents.length === 0) return null;
  // Offered in the project's own order: wait for it, briefly, rather than move a card later.
  if (!usual.settled && login === null && agentId === null) return null;
  return (
    <AgentSignInView
      available={available}
      refused={refused}
      arrives={waited.current}
      agents={agents}
      codeField={codeField}
      fixed={login !== null || agentId !== null}
      mateName={mateName}
      nameOf={nameOf}
      cancelling={cancelling}
      onCancel={stopPress}
      onFold={stopPress}
      onStart={onStart}
      onDismiss={onDismiss}
      onAddLogin={onAddLogin}
      onSubmitCode={onSubmitCode}
      terminal={terminal}
      title={login?.title}
      viewerSubject={viewerSubject}
      openCode={
        // Among every agent offered, never a dialog opened on one.
        environmentId === null || !hasOpenCode || login !== null || agentId !== null ? undefined : (
          <OpenCodeProviderKeys environmentId={environmentId} readOnly={keysReadOnly} />
        )
      }
    />
  );
}

/** What the login prints, in the theme's own colours. */
function SignInTerminal({
  agentId,
  environmentId,
  terminal,
}: {
  readonly agentId: ZeropsAgentId;
  readonly environmentId: EnvironmentId;
  readonly terminal: TerminalSessionInput;
}) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  return (
    <Suspense
      fallback={
        <div className="h-32">
          <Loading label="The sign-in" shape="room" />
        </div>
      }
    >
      <TerminalViewport
        advancedTypography={false}
        autoFocus={false}
        drawerHeight={128}
        environmentId={environmentId}
        focusRequestId={0}
        key={`${terminal.threadId}/${terminal.terminalId}`}
        keybindings={keybindings}
        onAddTerminalContext={NOOP}
        onSessionExited={NOOP}
        resizeEpoch={0}
        terminal={terminal}
        terminalLabel={`${AGENT_SIGN_IN_CARDS[agentId].name} sign-in`}
        touchScrollback={false}
        visible
      />
    </Suspense>
  );
}

const NOOP = () => {};
/** No member's name known. */
const NO_NAMES = (_subject: string): string | undefined => undefined;

/** How long a dialog shows a sign-in done before it closes itself. */
const SIGNED_IN_CLOSE_MS = 900;

/**
 * The sign-in where it is started outside the Mate's own view: the same module in a small dialog,
 * opened on the agent that was asked for, which closes itself a moment after the sign-in is done.
 * Closed by the person before that, it ends the sign-in (`useSignInLeave`), so a press beside it,
 * on the way back from the provider's page, does not close it.
 */
export function ZeropsAgentSignInDialog({
  environmentId,
  mateName,
  agentId,
  login = null,
  onClose,
  onAddLogin,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly mateName: string | null;
  readonly agentId: ZeropsAgentId | null;
  readonly login?: SignInLogin | null;
  readonly onClose: () => void;
  readonly onAddLogin?: (() => void) | undefined;
}) {
  const snapshot = zeropsAgentAuthView(useZeropsAgentAuth(environmentId)).snapshot;
  const shown = login?.agentId ?? agentId;
  const attempt =
    login !== null
      ? login.login
      : snapshot?.agents.find((agent) => agent.agentId === agentId)?.login;
  // Known once the Mate's logins are: an earlier success heard late is not this dialog's.
  const known = login !== null || snapshot !== null;
  const [opening, setOpening] = useState<SignInOpening | null>(null);
  if (known && opening === null) setOpening({ before: attempt });
  const signedIn = currentAttempt(attempt, opening)?.phase === "succeeded";
  const leaveSignIn = useSignInLeave(environmentId);
  const leave = () => {
    if (shown !== null) leaveSignIn(shown, attempt, login?.id);
    onClose();
  };
  useEffect(() => {
    if (!signedIn) return;
    const timer = window.setTimeout(onClose, SIGNED_IN_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [onClose, signedIn]);
  if (shown === null) return null;
  return (
    <Dialog
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open) leave();
      }}
      open
    >
      <ZeropsAgentSignInDialogPopup mateName={mateName} title={login?.title}>
        <ZeropsAgentSignIn
          agentId={login === null ? agentId : null}
          environmentId={environmentId}
          login={login}
          onDismiss={leave}
          onAddLogin={onAddLogin}
          mateName={mateName}
        />
      </ZeropsAgentSignInDialogPopup>
    </Dialog>
  );
}

/**
 * The small dialog's frame: its title and one sentence over the sign-in. Centred in the window, it
 * stays centred as a step, a code or what's happening opens and closes in it.
 */
export function ZeropsAgentSignInDialogPopup({
  mateName,
  title,
  children,
}: {
  readonly mateName: string | null;
  readonly title?: string | undefined;
  readonly children: ReactNode;
}) {
  // The panel, not the popup: the popup's forwarded ref is set only after the dialog has chosen
  // where focus starts, while the panel's is set before.
  const panel = useRef<HTMLDivElement>(null);
  return (
    <DialogPopup
      bottomStickOnMobile={false}
      className="max-w-xl"
      placement="center"
      // The dialog itself, never its first field or link: a focused code field before the page
      // is open asks for a code the person cannot have yet. Only replacing a sign-in starts on its
      // Cancel.
      initialFocus={() => {
        const dialog = panel.current?.closest<HTMLElement>("[data-slot=dialog-popup]") ?? null;
        return dialog?.querySelector<HTMLElement>("[data-sign-in-replace-cancel]") ?? dialog;
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {title !== undefined
            ? `Sign in ${title}`
            : mateName === null
              ? "Sign this Mate in"
              : `Sign ${mateName} in`}
        </DialogTitle>
      </DialogHeader>
      <DialogPanel ref={panel}>{children}</DialogPanel>
    </DialogPopup>
  );
}
