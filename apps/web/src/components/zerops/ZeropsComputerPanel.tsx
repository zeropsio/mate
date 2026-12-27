/**
 * The Your computers page: the person's own Macs, Windows PCs and Linux machines, which their Mate
 * works on, each in a folder of its own. It opens with the computers themselves, one row each, and
 * shows one computer's work under them (`ComputerActivity`, `CanDo`): the only one where there is
 * one, else the one the person stands on. With none connected the same card invites the first, by the steps
 * that connect it (`ConnectSteps`); another is connected from the page's foot. While `CONNECTING_PAUSED`,
 * one sentence replaces the steps and the press that opens them.
 */
import type {
  ComputerPress,
  ComputerSystem,
  ComputersView,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { CircleAlertIcon, LaptopIcon, PlusIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { askConfirm } from "../../confirmDialog";
import { useAtomCommand } from "../../state/use-atom-command";
import { zeropsCommands } from "../../state/zeropsCommands";
import { usePersonComputers } from "../../zerops/computersLinks";
import { MateSettingsLink } from "../settingsNext/mates/MateSettingsLink";
import { PanelEmpty, PanelGroup, PanelPageBody, PanelRows } from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { StateWord } from "../ui/state-word";
import { Text } from "../ui/text";
import {
  appPlainName,
  browserSystem,
  CONNECTING_PAUSED,
  CONNECTING_PAUSED_WORDS,
  shownComputer,
  type ComputerActed,
} from "./computer.logic";
import { ConnectPaused, ConnectSteps } from "./ZeropsComputerConnect";
import {
  CanDo,
  ComputerActivity,
  Fold,
  Part,
  systemWords,
  type ReadPicture,
} from "./ZeropsComputerDetail";

export interface ComputersPageProps {
  readonly view: ComputersView | "unavailable" | undefined;
  readonly mateName: string | undefined;
  /** The system the connecting line starts on: the one the person's browser runs on. */
  readonly firstSystem: ComputerSystem;
  /** What a press asks of one computer, by its id. */
  readonly onAct: (computer: string, act: ComputerPress) => Promise<ComputerActed>;
  /** One picture made on a computer, large enough to look at. */
  readonly readPicture: (computer: string, path: string) => ReturnType<ReadPicture>;
  /** The way to the Mate's settings, where an older Mate is updated. */
  readonly settingsLink: ReactNode;
  /** The page as a press left it: the computer stood on, the steps to connect another open. */
  readonly opened?: { readonly computer?: string; readonly connecting?: boolean };
}

export function ZeropsComputerPanel({
  threadRef,
  mateName,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly mateName: string | undefined;
}) {
  const environmentId = threadRef?.environmentId ?? null;
  const view = usePersonComputers(environmentId);
  const actCommand = useAtomCommand(zeropsCommands.computerAct, "zerops computer act");
  const pictureCommand = useAtomCommand(zeropsCommands.computerPicture, "zerops computer picture");
  const [firstSystem] = useState(() => browserSystem(navigator.platform));
  if (environmentId === null) return null;
  return (
    <ComputersPage
      firstSystem={firstSystem}
      mateName={mateName}
      onAct={async (computer, act) => {
        const result = await actCommand({
          environmentId,
          input: {
            computer,
            act: act.kind === "apps" && mateName !== undefined ? { ...act, mate: mateName } : act,
            readsAnswer: true,
          },
        });
        return AsyncResult.isSuccess(result) ? { took: true, ...result.value } : { took: false };
      }}
      readPicture={async (computer, path) => {
        const result = await pictureCommand({ environmentId, input: { computer, path } });
        return AsyncResult.isSuccess(result)
          ? { kind: "read", picture: result.value }
          : { kind: "failed" };
      }}
      settingsLink={<MateSettingsLink environmentId={environmentId} />}
      view={view}
    />
  );
}

/** The page, from the computers' view and what its presses do. */
export function ComputersPage(props: ComputersPageProps) {
  const { view } = props;
  const mateName = props.mateName ?? "This Mate";
  return (
    <section
      aria-label="Your computers"
      className="flex min-h-0 flex-1 flex-col"
      data-zerops-computer-panel=""
    >
      {view === undefined ? (
        <PanelPageBody>
          <Loading label="Reading your computers">
            <Card size="rows" variant="flat">
              <Row
                lead={<Skeleton className="size-8" />}
                line={<Skeleton className="my-1.5 block h-2.5 w-44 max-w-full" />}
                title={<Skeleton className="block h-3 w-28" />}
              />
            </Card>
          </Loading>
        </PanelPageBody>
      ) : view === "unavailable" ? (
        <PanelEmpty
          action={props.settingsLink}
          mark={<LaptopIcon />}
          title={`${mateName} needs an update`}
        >
          Its version can't use your computers yet.
        </PanelEmpty>
      ) : (
        <Computers {...props} mateName={mateName} view={view} />
      )}
    </section>
  );
}

/** How a computer stands, at its name's end: it answers, it is away, or the Mate still looks. */
function Presence({ one }: { readonly one: ComputerView }) {
  if (one.presence === "asking") {
    return <Spinner aria-label={`Looking for ${one.computer.name}`} size="sm" tone="muted" />;
  }
  return one.presence === "here" ? (
    <Badge dot tone="success">
      Connected
    </Badge>
  ) : (
    <Badge dot hollow tone="neutral">
      Away
    </Badge>
  );
}

/** What a computer the page does not stand on has going, said in its row. */
function Glance({ one }: { readonly one: ComputerView }) {
  if (one.presence !== "here") return systemWords(one);
  const { apps, settingUp } = one.computer;
  if (apps === "asking" && settingUp === true) {
    return (
      <StateWord pulse tone="info">
        Getting ready
      </StateWord>
    );
  }
  if (apps === "asking") return <StateWord tone="warning">Asks you something</StateWord>;
  if (apps === "blocked") return <StateWord tone="warning">Needs a permission</StateWord>;
  const [run] = one.runs;
  if (run !== undefined) {
    return (
      <StateWord pulse tone="info">
        {one.runs.length === 1 ? run.label : `${String(one.runs.length)} running`}
      </StateWord>
    );
  }
  if (one.app !== undefined) {
    return <StateWord pulse tone="info">{`${appPlainName(one.app)} open`}</StateWord>;
  }
  return systemWords(one);
}

/** A view with its computers: their list, the one stood on, and the way to connect another. */
function Computers({
  view,
  mateName,
  firstSystem,
  onAct,
  readPicture,
  opened,
}: Omit<ComputersPageProps, "view" | "mateName" | "settingsLink"> & {
  readonly view: ComputersView;
  readonly mateName: string;
}) {
  const { computers, connect } = view;
  const [picked, setPicked] = useState(opened?.computer);
  const [connecting, setConnecting] = useState(opened?.connecting === true);
  const [system, setSystem] = useState(firstSystem);
  const shown = shownComputer(computers, picked);
  // The page stays on the computer it opened on: work starting elsewhere never moves it.
  if (shown !== undefined && shown.id !== picked) setPicked(shown.id);
  // A computer that shows up while the person connects another is the one they meant.
  const ids = computers.map((one) => one.id).join("\n");
  const [seen, setSeen] = useState(ids);
  if (seen !== ids) {
    const before = new Set(seen.split("\n"));
    const arrived = computers.find((one) => !before.has(one.id));
    setSeen(ids);
    if (arrived !== undefined && connecting) {
      setConnecting(false);
      setPicked(arrived.id);
    }
  }
  const none = computers.length === 0;
  const several = computers.length > 1;
  // With none listed and more possible, the page invites nobody: there may be one already.
  const invites = none && !view.unreadable;
  return (
    <PanelPageBody>
      <div className="flex flex-col">
        <PanelRows data-zerops-computers={String(computers.length)}>
          {invites ? (
            <Row
              data-zerops-computer-invite=""
              lead={
                <LogoTile>
                  <LaptopIcon />
                </LogoTile>
              }
              line="Blender, native apps, a browser with a real graphics card."
              lineWraps
              title={`Let ${mateName} work on your computer`}
            />
          ) : null}
          {computers.map((one) => {
            const stood = several && one.id === shown?.id;
            const lead = (
              <LogoTile>
                <LaptopIcon />
              </LogoTile>
            );
            return several ? (
              <Row
                aria-current={stood ? "true" : undefined}
                data-zerops-computer={one.presence}
                key={one.id}
                lead={lead}
                line={stood ? systemWords(one) : <Glance one={one} />}
                meta={<Presence one={one} />}
                picked={stood}
                pressable
                render={<button onClick={() => setPicked(one.id)} type="button" />}
                title={one.computer.name}
              />
            ) : (
              <Row
                data-zerops-computer={one.presence}
                key={one.id}
                lead={lead}
                line={systemWords(one)}
                meta={<Presence one={one} />}
                title={one.computer.name}
              />
            );
          })}
          {view.unreadable ? (
            <Row
              data-zerops-computer-more=""
              lead={
                <LogoTile>
                  <CircleAlertIcon />
                </LogoTile>
              }
              line={`${mateName} can't read all it keeps about your computers.${CONNECTING_PAUSED ? "" : " If one is missing, connect it again."}`}
              lineWraps
              title={none ? "There may be computers connected" : "There may be more"}
            />
          ) : null}
          <Fold show={invites}>
            {CONNECTING_PAUSED ? (
              <ConnectPaused />
            ) : (
              <ConnectSteps lines={connect} onSystem={setSystem} system={system} />
            )}
          </Fold>
        </PanelRows>
        <Fold show={shown !== undefined}>
          {shown === undefined ? null : (
            <ComputerActivity
              key={shown.id}
              lines={connect}
              mateName={mateName}
              onAct={(act) => onAct(shown.id, act)}
              one={shown}
              readPicture={(path) => readPicture(shown.id, path)}
            />
          )}
        </Fold>
        <Fold show={shown !== undefined || (invites && !CONNECTING_PAUSED)}>
          <Part>
            <CanDo
              mateName={mateName}
              onAct={(act) =>
                shown === undefined ? Promise.resolve({ took: false }) : onAct(shown.id, act)
              }
              one={shown}
              system={system}
            />
          </Part>
        </Fold>
        <Fold show={!invites && connecting && !CONNECTING_PAUSED}>
          <Part>
            <PanelGroup
              action={
                <Button
                  aria-label="Close the steps"
                  onClick={() => setConnecting(false)}
                  size="icon-sm"
                  variant="ghost-muted"
                >
                  <XIcon />
                </Button>
              }
              data-zerops-computer-another=""
              title={none ? "Connect a computer" : "Connect another computer"}
            >
              <PanelRows>
                <ConnectSteps lines={connect} onSystem={setSystem} system={system} />
              </PanelRows>
            </PanelGroup>
          </Part>
        </Fold>
        <Fold show={!invites}>
          <Part>
            <div className="flex flex-wrap items-center gap-2" data-zerops-computer-foot="">
              {CONNECTING_PAUSED ? (
                <Text
                  className="min-w-0 flex-1 basis-60"
                  data-zerops-computer-paused=""
                  render={<p />}
                  variant="remark"
                >
                  {CONNECTING_PAUSED_WORDS}
                </Text>
              ) : connecting ? null : (
                <Button onClick={() => setConnecting(true)} size="xs" variant="outline">
                  <PlusIcon />
                  {none ? "Connect a computer" : "Connect another"}
                </Button>
              )}
              {shown === undefined ? null : (
                <Button
                  className="ms-auto"
                  data-zerops-computer-forget=""
                  onClick={() => {
                    void askConfirm({
                      title: `Forget ${shown.computer.name}?`,
                      description: `${mateName} can no longer work on it. ${shown.presence === "away" ? "Its connection is removed there once the computer is back on this project's VPN. " : ""}The files ${mateName} made there stay in the ZeropsMate folder.${CONNECTING_PAUSED ? " You can't connect it again while connecting is paused." : ""}`,
                      confirm: "Forget it",
                      tone: "destructive",
                    }).then((yes) => {
                      if (yes) void onAct(shown.id, { kind: "forget" });
                    });
                  }}
                  size="xs"
                  variant="outline"
                >
                  {several ? `Forget ${shown.computer.name}` : "Forget this computer"}
                </Button>
              )}
            </div>
          </Part>
        </Fold>
      </div>
    </PanelPageBody>
  );
}
