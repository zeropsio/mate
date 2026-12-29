/**
 * The Your computers page: the person's own Macs, Windows PCs and Linux machines, which their Mate
 * uses as far as they allow (`MayDo`; a Mate from before levels has `CanDo`). It opens with the
 * computers themselves, one row each, and shows one computer's work under them (`ComputerActivity`,
 * `CanDo`): the only one where there is one, else the one the person stands on. With none connected the
 * same card invites the first, by the steps that connect it (`ConnectSteps`); another is connected
 * under them. One that asks to be let in stands in its step, or over everything where no steps are
 * open. The page's foot never scrolls away: Stop and Forget stand there, one press each, every
 * computer's in a line under its own name.
 */
import type {
  ComputerPress,
  ComputerSystem,
  ComputersView,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import { AsyncResult } from "effect/reactivity";
import { CircleAlertIcon, LaptopIcon, PlusIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { appBasePath } from "../../basePath";
import { isElectron } from "../../env";
import { useAtomCommand } from "../../state/use-atom-command";
import { zeropsCommands } from "../../state/zeropsCommands";
import { useComputerEntry } from "../../zerops/computerEntry";
import { usePersonComputers } from "../../zerops/computersLinks";
import { MateSettingsLink } from "../settingsNext/mates/MateSettingsLink";
import { PanelEmpty, PanelGroup, PanelPageBody, PanelRows } from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { List } from "../ui/list";
import { Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Skeleton } from "../ui/skeleton";
import { Spinner, SpinnerOver } from "../ui/spinner";
import { StateWord } from "../ui/state-word";
import { Text } from "../ui/text";
import { ProjectAccessButton } from "./projects/ProjectPeople";
import { useOthersNearComputers } from "./useOthersNearComputers";
import {
  appPlainName,
  browserSystem,
  computerName,
  shownComputer,
  type ComputerActed,
  type ComputerLevel,
  connectLines,
  computerLevelOf,
  levelsOn,
  type LineFrom,
  atWork,
} from "./computer.logic";
import { type AskPresses, AskRows, ComingRows } from "./ZeropsComputerAsks";
import { ConnectSteps, type Others, OthersRow } from "./ZeropsComputerConnect";
import { type ComputerPurpose, LendRows, LevelRows, PurposeChoice } from "./ZeropsComputerLevels";
import { type LinesFor, MayDo } from "./ZeropsComputerMay";
import {
  CanDo,
  ComputerActivity,
  Fold,
  Part,
  systemWords,
  type ReadPicture,
  useComputerPress,
} from "./ZeropsComputerDetail";

export interface ComputersPageProps {
  readonly view: ComputersView | "unavailable" | undefined;
  readonly mateName: string | undefined;
  /** The system the connecting line starts on: the one the person's browser runs on. */
  readonly firstSystem: ComputerSystem;
  /** What a press asks of one computer, by its id. */
  readonly onAct: (computer: string, act: ComputerPress) => Promise<ComputerActed>;
  /** The person lets a computer that asks into the project. */
  readonly onLetIn: AskPresses["onLetIn"];
  /** One picture made on a computer, large enough to look at. */
  readonly readPicture: (computer: string, path: string) => ReturnType<ReadPicture>;
  /** The way to the Mate's settings, where an older Mate is updated. */
  readonly settingsLink: ReactNode;
  readonly others: Others;
  /** Where the line to paste comes from, and the project it is for. */
  readonly lineFrom: Omit<LineFrom, "mateName">;
  /** The page as presses left it: the computer stood on, the steps to connect another open, and what was chosen in them. */
  readonly opened?: {
    readonly computer?: string;
    readonly connecting?: boolean;
    readonly purpose?: ComputerPurpose;
    readonly level?: ComputerLevel;
    readonly may?: { readonly changing?: boolean; readonly raising?: ComputerLevel };
  };
}

interface PanelProps {
  readonly threadRef: ScopedThreadRef | null;
  readonly mateName: string | undefined;
}

export function ZeropsComputerPanel({ threadRef, mateName }: PanelProps) {
  return threadRef === null ? null : (
    <MatesComputers environmentId={threadRef.environmentId} mateName={mateName} />
  );
}

/** Where this page came from; the desktop app is no address, so its line names the web's own. */
const PAGE_ORIGIN = isElectron
  ? DEFAULT_HOSTED_APP_URL
  : `${window.location.origin}${appBasePath()}`;

function MatesComputers({
  environmentId,
  mateName,
}: {
  readonly environmentId: NonNullable<PanelProps["threadRef"]>["environmentId"];
  readonly mateName: string | undefined;
}) {
  const view = usePersonComputers(environmentId);
  const actCommand = useAtomCommand(zeropsCommands.computerAct, "zerops computer act");
  const pictureCommand = useAtomCommand(zeropsCommands.computerPicture, "zerops computer picture");
  const { names, access, projectId, projectName } = useOthersNearComputers(environmentId);
  const [firstSystem] = useState(() => browserSystem(navigator.platform));
  const { letIn: onLetIn, mateAddress } = useComputerEntry(environmentId, projectId);
  return (
    <ComputersPage
      firstSystem={firstSystem}
      mateName={mateName}
      onLetIn={onLetIn}
      onAct={async (computer, act) => {
        if (act.kind === "move" && view !== undefined && view !== "unavailable") {
          const key = view.computers.find(({ id }) => id === computer)?.moves;
          if (key === undefined) return { took: true };
          const answer = await onLetIn(key);
          if (answer.refused !== undefined || answer.left === true) return answer;
        }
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
      lineFrom={{
        origin: PAGE_ORIGIN,
        projectId,
        projectName,
        mateAddress,
      }}
      others={{
        names,
        access: access === undefined ? null : <ProjectAccessButton {...access} />,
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
  const { apps, settingUp, stopped } = one.computer;
  if (stopped !== undefined) return <StateWord tone="neutral">Stopped by you</StateWord>;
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

/**
 * One press of the page's foot on one computer; why it did not go through, over the foot's buttons.
 * Once it is `done` it leaves, unless the computer never said so itself: then it stays to press again.
 */
function FootButton({
  id,
  onAct,
  act,
  mark,
  words,
  doing,
  unheard,
  variant,
  done = false,
  asks,
}: {
  readonly id: string;
  readonly onAct: ComputersPageProps["onAct"];
  readonly act: ComputerPress;
  readonly mark: "stop" | "forget";
  readonly words: string;
  readonly doing: string;
  readonly unheard: string;
  readonly variant: "outline" | "secondary";
  readonly done?: boolean;
  /** What is lost with it. It asks once then, as `TurnOffLink`: a second press in one place keeps it. */
  readonly asks?: string | undefined;
}) {
  const [asking, setAsking] = useState(false);
  const { busy, refused, press } = useComputerPress((now) => onAct(id, now), unheard);
  if (done && refused === undefined) return null;
  if (asking && asks !== undefined)
    return (
      <>
        <Text className="order-first basis-full text-end" variant="description">
          {asks}
        </Text>
        <Button
          onClick={() => {
            setAsking(false);
            press(act);
          }}
          size="sm"
          variant="destructive"
        >
          Forget and delete
        </Button>
        <Button autoFocus onClick={() => setAsking(false)} size="sm" variant="secondary">
          Keep it
        </Button>
      </>
    );
  return (
    <>
      <Button
        aria-busy={busy || undefined}
        {...{ [`data-zerops-computer-${mark}`]: "" }}
        disabled={busy}
        onClick={() => (asks === undefined ? press(act) : setAsking(true))}
        size="sm"
        variant={variant}
      >
        <SpinnerOver waitsFor={busy ? doing : undefined}>{words}</SpinnerOver>
      </Button>
      {refused === undefined ? null : (
        <Text
          className="order-first basis-full text-end"
          data-zerops-computer-unsure=""
          role="alert"
          variant="error"
        >
          {refused}
        </Text>
      )}
    </>
  );
}

/** A view with its computers: their list, the one stood on, and the way to connect another. */
function Computers({
  view,
  mateName,
  firstSystem,
  onAct,
  onLetIn,
  readPicture,
  others,
  lineFrom,
  settingsLink,
  opened,
}: Omit<ComputersPageProps, "view" | "mateName"> & {
  readonly view: ComputersView;
  readonly mateName: string;
}) {
  const { computers, connect } = view;
  const [picked, setPicked] = useState(opened?.computer);
  const [connecting, setConnecting] = useState(opened?.connecting === true);
  const [pickedSystem, setSystem] = useState(firstSystem);
  const [purpose, setPurpose] = useState(opened?.purpose);
  const lends = purpose === "lend";
  // Only a Mac can close the space so far.
  const system = lends ? "mac" : pickedSystem;
  const [ticked, setTicked] = useState<ComputerLevel>(
    opened?.level ?? (opened?.purpose === "files" ? "files" : "programs"),
  );
  // Let in, and on its way here; another that asks then is one to decide about.
  const [letIn, setLetIn] = useState(false);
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
    if (arrived !== undefined) setLetIn(false);
    if (arrived !== undefined && connecting) {
      setConnecting(false);
      setPicked(arrived.id);
    }
  }
  const none = computers.length === 0;
  const several = computers.length > 1;
  // With none listed and more possible, the page invites nobody: there may be one already.
  const invites = none && !view.unreadable;
  // A Mate from before levels has its own line and its own words for what it can do.
  const levels = view.levels === true;
  const { entry } = view;
  const linesFor: LinesFor = (allowed) =>
    levels ? connectLines(connect, { ...lineFrom, mateName }, allowed, entry?.word) : connect;
  // Apps ticked for a Mac are none on another system.
  const level = lends ? "lend" : levelsOn(system).includes(ticked) ? ticked : "programs";
  const asks = entry?.asks.filter((ask) => ask.in !== true) ?? [];
  const onTheirWay = entry?.asks.filter((ask) => ask.in === true) ?? [];
  const coming =
    onTheirWay.length === 0 ? undefined : (
      <ComingRows
        asks={onTheirWay}
        mateName={mateName}
        onAct={async (key, act) => {
          const acted = await onAct(key, act);
          if (acted.took && acted.refused === undefined) setLetIn(false);
          return acted;
        }}
      />
    );
  const asking =
    asks.length === 0 ? undefined : (
      <AskRows
        asks={asks}
        mateName={mateName}
        onAct={onAct}
        onLetIn={async (key) => {
          const answer = await onLetIn(key);
          if (answer.refused === undefined && answer.left !== true) setLetIn(true);
          return answer;
        }}
      />
    );
  // The step it stands in is drawn once the person said what for.
  const inSteps = (invites || connecting) && purpose !== undefined;
  // One let in before these steps were opened is no part of them.
  const comesInSteps = inSteps && letIn;
  const open = () => {
    setLetIn(false);
    setConnecting(true);
  };
  /** A Mate from before computers had a way of their own: its line leads nowhere on one that is not here. */
  const updateFirst = (what: string) => (
    <Row
      control={settingsLink}
      data-zerops-computer-old=""
      lead={
        <LogoTile>
          <CircleAlertIcon />
        </LogoTile>
      }
      line={`Its version can't connect ${what} yet.`}
      lineWraps
      title={`${mateName} needs an update`}
    />
  );
  const steps =
    entry !== undefined ? (
      <ConnectSteps
        code={{ asking, letIn, coming: comesInSteps ? coming : undefined }}
        choice={{
          what: {
            title: `What should ${mateName} do there?`,
            rows: (
              <PurposeChoice
                mateName={mateName}
                onPurpose={(next) => {
                  setPurpose(next);
                  setTicked(next === "files" ? "files" : "programs");
                }}
                purpose={purpose}
              />
            ),
          },
          settled: lends,
          note: lends ? (
            <>
              <LendRows mateName={mateName} />
              <div className="-mx-2.5 flex flex-col">
                <OthersRow lent mateName={mateName} others={others} />
              </div>
            </>
          ) : purpose === "files" ? (
            <Text render={<p />} variant="remark">
              Or drop files into the chat: that needs no setup.
            </Text>
          ) : undefined,
          may:
            purpose === undefined || lends
              ? undefined
              : {
                  title: `Choose what ${mateName} may do`,
                  rows: (
                    <>
                      <LevelRows
                        level={level}
                        mateName={mateName}
                        onLevel={(next) => {
                          setTicked(next);
                          if (next === "files") setPurpose("files");
                          else if (purpose === "files") setPurpose("beside");
                        }}
                        system={system}
                        tight
                      />
                      <OthersRow
                        filesOnly={level === "files"}
                        mateName={mateName}
                        others={others}
                      />
                    </>
                  ),
                },
        }}
        lines={linesFor(level)}
        onSystem={setSystem}
        system={system}
      />
    ) : (
      updateFirst(none ? "a computer" : "another computer")
    );
  // Another one the Mate has work on is stopped from here too, in a line of its own over the shown one's.
  const footed = computers
    .filter((one) => one.id === shown?.id || (view.stops === true && atWork(one)))
    .toSorted((one, other) => Number(one.id === shown?.id) - Number(other.id === shown?.id));
  return (
    <>
      <PanelPageBody>
        <div className="flex flex-col">
          <PanelRows data-zerops-computers={String(computers.length)}>
            <Fold show={asking !== undefined && !inSteps}>{asking}</Fold>
            <Fold show={coming !== undefined && !comesInSteps}>{coming}</Fold>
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
                  title={computerName(one, computers)}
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
                line={`${mateName} can't read all it keeps about your computers. If one is missing, connect it again.`}
                lineWraps
                title={none ? "There may be computers connected" : "There may be more"}
                titleWraps
              />
            ) : null}
            <Fold show={invites}>{steps}</Fold>
          </PanelRows>
          <Fold show={shown !== undefined}>
            {shown === undefined ? null : (
              <ComputerActivity
                key={shown.id}
                level={levels ? computerLevelOf(shown.computer) : undefined}
                again={
                  entry === undefined ? updateFirst(`${shown.computer.name} again`) : undefined
                }
                lines={linesFor()}
                mateName={mateName}
                onAct={(act) => onAct(shown.id, act)}
                one={shown}
                readPicture={(path) => readPicture(shown.id, path)}
              />
            )}
          </Fold>
          <Fold show={shown !== undefined}>
            <Part>
              {shown === undefined ? null : levels ? (
                <MayDo
                  key={shown.id}
                  linesFor={linesFor}
                  mateName={mateName}
                  onAct={(act) => onAct(shown.id, act)}
                  one={shown}
                  opened={opened?.may}
                  others={others}
                />
              ) : (
                <CanDo mateName={mateName} onAct={(act) => onAct(shown.id, act)} one={shown} />
              )}
            </Part>
          </Fold>
          <Fold show={!invites && connecting}>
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
                <PanelRows>{steps}</PanelRows>
              </PanelGroup>
            </Part>
          </Fold>
          <Fold show={!invites && !connecting}>
            <Part>
              <Button onClick={open} size="xs" variant="outline">
                <PlusIcon />
                {none ? "Connect a computer" : "Connect another"}
              </Button>
            </Part>
          </Fold>
        </div>
      </PanelPageBody>
      {footed.length === 0 ? null : (
        <List className="flex-none" data-zerops-computer-foot="" edges="top">
          {footed.map((one) => (
            <div
              aria-label={several ? computerName(one, computers) : undefined}
              className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 px-5 py-3"
              data-zerops-computer-foot-of={one.id === shown?.id ? "shown" : "other"}
              key={one.id}
              role="group"
            >
              {several ? (
                <div className="me-auto min-w-0">
                  <Text render={<p />} truncate variant="heading">
                    {computerName(one, computers)}
                  </Text>
                  <Text render={<p />} truncate variant="remark">
                    <Glance one={one} />
                  </Text>
                </div>
              ) : null}
              {one.id === shown?.id ? (
                <FootButton
                  act={{ kind: "forget" }}
                  asks={
                    one.computer.level === "lend"
                      ? `The space goes too, with everything ${mateName} made there.`
                      : undefined
                  }
                  doing="Forgetting"
                  id={one.id}
                  key="forget"
                  mark="forget"
                  onAct={onAct}
                  unheard={`${mateName} did not answer, so it is still connected. Try again.`}
                  variant="outline"
                  words={several ? "Forget" : "Forget this computer"}
                />
              ) : null}
              {view.stops === true && one.presence === "here" ? (
                <FootButton
                  act={{ kind: "stop-all" }}
                  done={one.computer.stopped !== undefined}
                  doing={`Stopping ${mateName}`}
                  id={one.id}
                  key="stop"
                  mark="stop"
                  onAct={onAct}
                  unheard={`${mateName} did not answer, so it may still work there. Try again.`}
                  variant="secondary"
                  words={several ? `Stop ${mateName}` : `Stop ${mateName} here`}
                />
              ) : null}
            </div>
          ))}
        </List>
      )}
    </>
  );
}
