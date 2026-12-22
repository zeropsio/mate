/**
 * The Mac panel: the app an agent opened on the paired Mac, live, through the
 * same viewer as the agent's browser. A click is sent as a click at a pixel of
 * the captured window; printable keys are gathered and sent as one piece of
 * text once the person pauses (agent-device types text on macOS, it has no
 * key presses). A click or typing here is the person's own go-ahead, so it
 * reaches the app even while someone works on the Mac; the line says so.
 */
import type { ScopedThreadRef, ZeropsMacInput } from "@t3tools/contracts";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  CircleHelpIcon,
  HourglassIcon,
  LaptopIcon,
  LinkIcon,
  MoonIcon,
  RefreshCwIcon,
} from "lucide-react";
import { zeropsTokenManagementUrl } from "@t3tools/client-runtime/zerops/gui";
import { useRef, useState, type ReactNode } from "react";

import { askConfirm } from "../../confirmDialog";
import { useAtomCommand } from "../../state/use-atom-command";
import { zeropsCommands } from "../../state/zeropsCommands";
import { useMateMacView } from "../../zerops/macViewLinks";
import {
  PanelEmpty,
  PanelGroup,
  PanelPageBody,
  PanelReading,
  PanelRows,
} from "../sidePanel/PanelPageParts";
import { LiveFrameViewer, type LiveFrameKey } from "./LiveFrameViewer";
import { MateSettingsLink } from "../settingsNext/mates/MateSettingsLink";
import { Button, InlineButton } from "../ui/button";
import { CopyLine } from "../ui/copy-line";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Row } from "../ui/row";
import { StepNumber } from "../ui/step-number";
import { Badge } from "~/components/ui/badge";
import { Text } from "~/components/ui/text";

/** A step of what the person does on the Mac: its words, then its command or what it needs. */
interface MacStepWords {
  readonly words: string;
  readonly command?: string | undefined;
  readonly more?: ReactNode;
}

/**
 * Numbered steps on the Mac as the page's rows: each its number as the mark, its words as the
 * name, and under them, on the same text edge, its command to copy or what it needs.
 */
function MacSteps({
  steps,
  name,
}: {
  readonly steps: ReadonlyArray<MacStepWords>;
  readonly name: string;
}) {
  return (
    <PanelRows data-zerops-mac-steps={name}>
      {steps.map((step, index) => (
        <Row
          key={step.words}
          lead={<StepNumber n={index + 1} />}
          reading={
            step.command === undefined && step.more === undefined ? undefined : (
              <div className="flex min-w-0 flex-col gap-2 pt-1.5">
                {step.command === undefined ? null : (
                  <CopyLine label="the command" value={step.command} wrap />
                )}
                {step.more}
              </div>
            )
          }
          size="md"
          title={step.words}
          titleWraps
        />
      ))}
    </PanelRows>
  );
}

/** A page to install from, opened beside the app. */
function InstallLink({ href, children }: { readonly href: string; readonly children: ReactNode }) {
  return (
    <InlineButton render={<a href={href} rel="noreferrer" target="_blank" />}>
      {children}
      <ArrowUpRightIcon aria-hidden="true" />
    </InlineButton>
  );
}

/** Each thing the Mac needs: its name, then how to get it. */
const READY_NAME_CLASS = "text-body leading-4.5 font-semibold text-foreground";
const READY_HOW_CLASS =
  "flex flex-wrap items-center gap-x-3 gap-y-1 text-body leading-4.5 text-muted-foreground";

/**
 * What the Mac needs before it pairs (the owner, 2026-10-12: "this should like say zcli +
 * wgtools etc and link to install"), as the pairing script checks it: zcli signed in, WireGuard
 * for its VPN, Node.js from its own installer — macOS keeps the permissions it grants node at that
 * path across updates, never at Homebrew's — and, optionally, Xcode's command-line tools for the
 * smooth live view. Under its step's words, on their edge.
 */
function macReady() {
  return (
    <ul className="flex flex-col gap-3" data-zerops-mac-ready="">
      <li className="flex flex-col gap-1.5">
        <span className={READY_NAME_CLASS}>zcli, signed in</span>
        <span className={READY_HOW_CLASS}>
          <InstallLink href="https://docs.zerops.io/references/cli">Install zcli</InstallLink>
          <InstallLink href={zeropsTokenManagementUrl()}>Make a token</InstallLink>
          <span>
            then{" "}
            <code className="font-mono text-caption text-foreground">zcli login &lt;token&gt;</code>
          </span>
        </span>
      </li>
      <li className="flex flex-col gap-1.5">
        <span className={READY_NAME_CLASS}>WireGuard tools, for the VPN</span>
        <span className={READY_HOW_CLASS}>
          <InstallLink href="https://brew.sh/">Homebrew</InstallLink>
          <span>then</span>
        </span>
        <CopyLine label="the command" value="brew install wireguard-tools" wrap />
      </li>
      <li className="flex flex-col gap-1.5">
        <span className={READY_NAME_CLASS}>Node.js 22.12 or newer</span>
        <span className={READY_HOW_CLASS}>
          <InstallLink href="https://nodejs.org/en/download">The nodejs.org installer</InstallLink>
          <span>not Homebrew's: macOS keeps node's permissions across its updates</span>
        </span>
      </li>
      <li className="flex flex-col gap-1.5">
        <span className={READY_NAME_CLASS}>
          Xcode's command-line tools{" "}
          <span className="ms-1.5 font-medium text-muted-foreground">optional</span>
        </span>
        <span className={READY_HOW_CLASS}>
          <span>For the smooth live view and building apps.</span>
        </span>
        <CopyLine label="the command" value="xcode-select --install" wrap />
      </li>
    </ul>
  );
}

/**
 * What the person does on their Mac while the view waits on them, with the Mate's own commands
 * (the VPN first, then the pairing): pairing it, reaching it again — pairing it again folded
 * under that, for when nothing else helps — or pairing it again.
 */
function macSteps({
  status,
  pairCommands,
}: {
  readonly status: "not-paired" | "unreachable" | "no-helper";
  readonly pairCommands: ReadonlyArray<string>;
}) {
  const [vpn, pair] = pairCommands;
  if (status === "not-paired") {
    return (
      <MacSteps
        name={status}
        steps={[
          { words: "Get the Mac ready.", more: macReady() },
          {
            words: "In Terminal, connect it to this project's VPN. It asks for the Mac's password.",
            command: vpn,
          },
          {
            words:
              "Then pair it with this Mate. Allow node in Accessibility and Screen Recording when macOS asks.",
            command: pair,
          },
        ]}
      />
    );
  }
  if (status === "no-helper") {
    return (
      <MacSteps
        name={status}
        steps={[{ words: "In Terminal on the Mac, pair it again.", command: pair }]}
      />
    );
  }
  return (
    <>
      <MacSteps
        name={status}
        steps={[
          { words: "Wake it and sign in." },
          { words: "Connect its VPN in Terminal.", command: vpn },
        ]}
      />
      {pair === undefined ? null : (
        <Collapsible data-zerops-mac-again render={<div className="mt-1.5 w-full text-left" />}>
          <CollapsibleTrigger className="group/more inline-flex items-center gap-1.5 rounded-mark text-body text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            Still not answering? Pair it again
            <ChevronDownIcon
              aria-hidden="true"
              className="size-3.5 transition-[rotate] duration-150 ease-out-strong group-data-panel-open/more:rotate-180 motion-reduce:transition-none"
            />
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <div className="pt-2.5">
              <CopyLine label="the command" value={pair} wrap />
            </div>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </>
  );
}

/** The panel's states with nothing to show: each its mark, its headline and its one line. */
type MacWaitKind =
  | "not-paired"
  | "busy"
  | "unreachable"
  | "no-helper"
  | "no-app"
  | "unreadable"
  | "unavailable";

/** The mark of the state the view waits in: why it waits, or the Mac itself. */
const WAIT_MARK: Record<MacWaitKind, typeof LaptopIcon> = {
  "not-paired": LinkIcon,
  busy: HourglassIcon,
  unreachable: MoonIcon,
  "no-helper": RefreshCwIcon,
  "no-app": LaptopIcon,
  unreadable: CircleHelpIcon,
  unavailable: LaptopIcon,
};

/**
 * The way out of a pairing, opened from the first group's end: the Mac's setup removed (which also has
 * the Mate forget the Mac) and the VPN, or, for a Mac that is gone or does not answer, the Mate
 * forgetting it right here.
 */
function MacRemoval({
  removeCommands,
  onForget,
}: {
  readonly removeCommands: ReadonlyArray<string>;
  readonly onForget: () => void;
}) {
  const [remove, vpn] = removeCommands;
  return (
    <PanelGroup data-zerops-mac-remove="" title="Remove this Mac">
      <MacSteps
        name="remove"
        steps={[
          {
            words:
              "In Terminal on the Mac, remove this Mate's setup. The Mate forgets the Mac too.",
            command: remove,
          },
          { words: "Then disconnect the VPN, if nothing else needs it.", command: vpn },
        ]}
      />
      <Text
        className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5"
        render={<p />}
        variant="description"
      >
        Mac gone, or not answering?
        <Button onClick={onForget} size="sm" variant="destructive">
          Forget it here
        </Button>
      </Text>
    </PanelGroup>
  );
}

/** How long typing pauses before what was typed goes to the app. */
const TYPING_PAUSE_MS = 150;

/** A key that types a character: one printable character, without a shortcut's modifier. */
function typedText(key: LiveFrameKey): string | undefined {
  return key.key.length === 1 && !key.metaKey && !key.ctrlKey ? key.key : undefined;
}

export function ZeropsMacPanel({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  const environmentId = threadRef?.environmentId ?? null;
  const view = useMateMacView(environmentId);
  const sendInputCommand = useAtomCommand(zeropsCommands.macInput, "zerops mac input");
  const forgetCommand = useAtomCommand(zeropsCommands.macForget, "zerops mac forget");
  const typedRef = useRef("");
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Remove this Mac, pressed at the first group's end: its steps stand at the top of the page.
  const [removing, setRemoving] = useState(false);

  const send = (input: ZeropsMacInput) => {
    if (environmentId !== null) void sendInputCommand({ environmentId, input });
  };
  const flushTyped = () => {
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = undefined;
    const text = typedRef.current;
    typedRef.current = "";
    if (text !== "") send({ kind: "text", text });
  };
  if (environmentId === null) return null;

  const live = view !== undefined && view !== "unavailable" ? view : undefined;
  const macName = live?.macName ?? "the Mac";
  const frame = live?.status === "live" ? live.frame : undefined;
  const inputDisabled = live?.status !== "live";

  // While there is nothing to show, the page says so: the state's mark, a headline and one plain
  // line, or, where it waits on the person, that line over their steps on the Mac.
  const wait: { readonly kind: MacWaitKind; readonly title: string; readonly line: string } | null =
    view === "unavailable"
      ? {
          kind: "unavailable",
          title: "The Mac view needs an update",
          line: "This Mate's version doesn't include it yet.",
        }
      : live === undefined
        ? null
        : live.status === "not-paired"
          ? {
              kind: "not-paired",
              title: "Pair a Mac",
              line: "Build and run macOS apps on it, and use them from here.",
            }
          : live.status === "unreachable" && live.busy
            ? {
                kind: "busy",
                title: `${macName} is busy`,
                line: "It's connected, but too busy to answer. The Mate tries again on its own.",
              }
            : live.status === "unreachable"
              ? {
                  kind: "unreachable",
                  title: `${macName} isn't answering`,
                  line: "It's asleep, signed out, or off this project's VPN.",
                }
              : live.status === "no-app"
                ? {
                    kind: "no-app",
                    title: `Nothing open on ${macName}`,
                    line: "An app a Mate opens there shows here, live.",
                  }
                : live.status === "no-helper"
                  ? {
                      kind: "no-helper",
                      title: `Pair ${macName} again`,
                      line: "It was paired before the live view, so nothing shows here yet.",
                    }
                  : live.status === "unreadable"
                    ? {
                        kind: "unreadable",
                        // Never "Pair a Mac" or "Nothing open": the Mate cannot tell which right now.
                        title:
                          live.macName === undefined
                            ? "Can't tell which Mac is set up here"
                            : `Can't read what's open on ${macName}`,
                        line: "The Mate tries again on its own.",
                      }
                    : null;
  const line =
    live?.status === "live" && live.inUse
      ? `Someone is using ${macName} right now. Clicks and typing here still reach the app.`
      : null;
  // The person's next step on the Mac, wherever the view waits on one and the Mate said how.
  const steps =
    live !== undefined &&
    live.pairCommands !== undefined &&
    (live.status === "not-paired" || live.status === "unreachable" || live.status === "no-helper")
      ? macSteps({ pairCommands: live.pairCommands, status: live.status })
      : null;

  const handlePointer = (kind: "press" | "release" | "drag", point: { x: number; y: number }) => {
    if (kind !== "press" || inputDisabled) return;
    flushTyped();
    send({ kind: "click", x: Math.round(point.x), y: Math.round(point.y) });
  };

  const handleKey = (kind: "down" | "up", key: LiveFrameKey) => {
    const text = typedText(key);
    if (kind !== "down" || inputDisabled || text === undefined) return;
    typedRef.current += text;
    clearTimeout(typingTimerRef.current);
    // Fires even once the panel closed, so what was typed last still reaches the app.
    typingTimerRef.current = setTimeout(flushTyped, TYPING_PAUSE_MS);
  };

  const forget = () => {
    void askConfirm({
      title: `Forget ${macName}?`,
      description:
        "This Mate stops using it, and the Mac tab offers to connect a Mac again. What was set up on the Mac stays there until you remove it.",
      confirm: "Forget",
      tone: "destructive",
    }).then((yes) => {
      if (yes) void forgetCommand({ environmentId, input: {} });
    });
  };
  const removal =
    live?.removeCommands === undefined || !removing ? null : (
      <MacRemoval onForget={forget} removeCommands={live.removeCommands} />
    );
  const Mark = wait === null ? null : WAIT_MARK[wait.kind];
  const removePress =
    live?.removeCommands === undefined ? null : (
      <Button
        aria-expanded={removing}
        data-pressed={removing || undefined}
        onClick={() => setRemoving((open) => !open)}
        size="sm"
        variant="ghost"
      >
        Remove this Mac
      </Button>
    );

  return (
    <section
      aria-label="The paired Mac"
      className="flex min-h-0 flex-1 flex-col"
      data-zerops-mac-panel
    >
      {view === undefined ? (
        <PanelReading label="Reading the Mac" shape="room" />
      ) : wait !== null && Mark !== null && steps === null && removal === null ? (
        <div className="contents" data-zerops-mac-wait={wait.kind}>
          <PanelEmpty
            action={
              view === "unavailable" ? (
                <MateSettingsLink environmentId={environmentId} />
              ) : (
                removePress
              )
            }
            mark={<Mark />}
            title={wait.title}
          >
            <span data-zerops-mac-line>{wait.line}</span>
          </PanelEmpty>
        </div>
      ) : (
        <PanelPageBody>
          {removal}
          {wait !== null ? (
            <PanelGroup action={removePress} data-zerops-mac-wait={wait.kind} title="On your Mac">
              {/* What it waits in, said once, over what the person does about it. */}
              <Text render={<p />} variant="description" data-zerops-mac-line>
                <Text variant="heading">{wait.title}.</Text> {wait.line}
              </Text>
              {steps}
            </PanelGroup>
          ) : (
            <PanelGroup
              action={
                <span className="flex items-center gap-2">
                  {frame === undefined &&
                  (live?.status === "connecting" || live?.status === "live") ? (
                    <Badge dot pulse tone="info">
                      Connecting
                    </Badge>
                  ) : null}
                  {removePress}
                </span>
              }
              title={live?.macName ?? "Mac"}
            >
              {line === null ? null : (
                <Text render={<p />} variant="note" data-zerops-mac-line>
                  {line}
                </Text>
              )}
              {frame === undefined ? null : (
                <LiveFrameViewer
                  alt={live?.app === undefined ? "The app on the Mac" : `${live.app} on ${macName}`}
                  boxClassName="relative overflow-hidden rounded-card border border-(--zerops-flat-card-border)"
                  canvasData={{ "data-zerops-mac-input-disabled": inputDisabled }}
                  frame={frame}
                  inputDisabled={inputDisabled}
                  inputLabel="The app on the Mac — click or type to use it"
                  onKey={handleKey}
                  onPointer={handlePointer}
                />
              )}
            </PanelGroup>
          )}
        </PanelPageBody>
      )}
    </section>
  );
}
