/**
 * The forms a project's sources of tasks are set with — its GitHub repository and label, its
 * channel on Slack or Discord, its webhooks, its schedules — drawn from what is read of each, in
 * the room its final shape takes. The project's Automation page opens them as its next level.
 */
import { hostTimeZone } from "@t3tools/shared/dateWords";
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import type {
  AppIntakeRead,
  AppSetting,
  TaskSourceSettingValue,
} from "@t3tools/client-runtime/data";
import { APPROVAL_CHOICES } from "../../settings/taskApproval";
import { SourceReading } from "../../settings/SourceReading";
import type {
  HqIntakeView,
  HqScheduleRequest,
  HqScheduleRule,
  HqScheduleView,
  HqWebhookView,
} from "@t3tools/shared/hqIntake";
import { DEFAULT_INTAKE_LABEL } from "@t3tools/shared/hqIntake";
import {
  type ComponentProps,
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useId,
  useState,
} from "react";

import { CodeBlock } from "~/components/ui/code-block";
import { CopyLine } from "~/components/ui/copy-line";
import type { TaskSourceControls } from "~/zerops/useTaskSourceSettings";

import { Button, InlineButton } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Textarea } from "../../ui/textarea";
import { WaitLine } from "../WaitLine";
import {
  NamedCopyLine,
  IntakeRoom,
  NotKnown,
  pressWords,
  Problem,
  PublicChoice,
  TextField,
  writeUnderWay,
} from "../../settings/automationParts";
import {
  intakeAnswerLine,
  intakeLine,
  sourceReading,
} from "../../settings/automatedMatesSettings.logic";
import {
  channelLine,
  type slackRefusal,
  scheduleLine,
  scheduleReading,
  scheduleFormRequest,
  workingWords,
} from "../../settings/taskSourcesSettings.logic";
import { emptied, useOwnWrite } from "../../settings/useOwnWrite";
import { tasksWaitingWords } from "../SidebarMateRow.logic";
import { slackChannelForm, webhookDisplay } from "./projectAutomation.logic";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";

type Controls<F extends AppSetting> = TaskSourceControls<F>;

/** HQ's own label on an issue whose task waits for a person's answer: no form takes tasks by it. */
const BLOCKED_LABEL = "mate:blocked";

/** A schedule's brief brings the markdown drawer, which Settings fetches only where one stands. */
const TaskBrief = lazy(() =>
  import("../TaskBrief").then((module) => ({ default: module.TaskBrief })),
);

/** A schedule's brief: its words at once, drawn as markdown when the drawer is here. */
function ScheduleBrief({ text }: { readonly text: string }) {
  return (
    <Suspense fallback={<p className="whitespace-pre-wrap">{text}</p>}>
      <TaskBrief text={text} />
    </Suspense>
  );
}

// ── GitHub issues ───────────────────────────────────────────────────────────────────────────

/** One application's intake: where it takes tasks from, or the choice of where, from what is read. */
export function AppIntakeView({
  appId,
  name,
  choices,
  reposRead,
  reposFailure,
  read,
  onSet,
  onStop,
  onReadAgain,
  githubApp,
  onConnect,
}: {
  readonly appId: string;
  readonly name: string;
  readonly choices: ReadonlyArray<string>;
  /** The name of the organization's GitHub app the intake's repository goes through, where read. */
  readonly githubApp?: string | undefined;
  readonly reposRead: boolean;
  /** HQ's reason its repositories could not be read: said, with *Try again*. */
  readonly reposFailure?: string | undefined;
  readonly onReadAgain?: (() => void) | undefined;
  /** Connects the project's code to GitHub, where none of it is there yet. */
  readonly onConnect?: (() => void) | undefined;
  readonly read: AppIntakeRead;
  /** `takesPublic`: it takes a public repository's issues too. */
  readonly onSet: (repo: string, label: string, takesPublic: boolean) => void;
  readonly onStop: () => void;
}) {
  const [repo, setRepo] = useState<string | null>(null);
  const [label, setLabel] = useState(DEFAULT_INTAKE_LABEL);
  const [takesPublic, setTakesPublic] = useState(false);
  const labelId = useId();
  const publicId = useId();
  const chosen = repo ?? choices[0] ?? null;
  const working = read.action.kind === "working";
  const reserved = label.trim().toLowerCase() === BLOCKED_LABEL;
  const problem = reserved
    ? `Mate puts ${BLOCKED_LABEL} on an issue that waits for an answer. Choose another label.`
    : read.action.kind === "failed" || read.action.kind === "unresolved"
      ? read.action.words
      : null;
  return (
    <li className="grid gap-2" data-zerops-intake-app={appId}>
      <Text render={<p />} variant="heading">
        {name}
      </Text>
      {read.intake === undefined ? (
        <IntakeRoom choice>
          <Text render={<p />} variant="note">
            <WaitLine inline text="Reading…" />
          </Text>
        </IntakeRoom>
      ) : read.intake !== null ? (
        <IntakeRoom choice>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text render={<p />} variant="note">
              {[intakeLine(read.intake), tasksWaitingWords(read.intake.waiting)]
                .filter((part) => part !== undefined)
                .join(" · ")}
            </Text>
            <Button disabled={working} onClick={onStop} size="sm" variant="ghost">
              Stop taking tasks
            </Button>
          </div>
          <SourceReading reading={sourceReading(read.intake)} />
        </IntakeRoom>
      ) : !reposRead && reposFailure !== undefined ? (
        <IntakeRoom choice>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text render={<p />} variant="note" role="alert">
              {couldntRead("its repositories", reposFailure)}
            </Text>
            {onReadAgain === undefined ? null : (
              <Button onClick={onReadAgain} size="sm" variant="secondary">
                Try again
              </Button>
            )}
          </div>
        </IntakeRoom>
      ) : !reposRead ? (
        <IntakeRoom choice>
          <Loading count={3} label="Its repositories" shape="rows" />
        </IntakeRoom>
      ) : chosen === null ? (
        <IntakeRoom choice>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text render={<p />} variant="note">
              Mirror its code to GitHub to take tasks from its issues.
            </Text>
            {onConnect === undefined ? null : (
              <Button onClick={onConnect} size="sm" variant="secondary">
                Connect to GitHub
              </Button>
            )}
          </div>
        </IntakeRoom>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const typed = label.trim();
            if (typed.length === 0 || reserved) return;
            onSet(chosen, typed, takesPublic);
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid min-w-56 gap-1.5">
              <Label>Repository</Label>
              <Select
                onValueChange={(next) => {
                  if (typeof next === "string") setRepo(next);
                }}
                value={chosen}
              >
                <SelectTrigger aria-label={`${name}'s GitHub repository`} size="sm">
                  <SelectValue>{chosen}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {choices.map((choice) => (
                    <SelectItem key={choice} value={choice}>
                      {choice}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="grid w-32 gap-1.5">
              <Label htmlFor={labelId}>Label</Label>
              <Input
                aria-invalid={reserved ? true : undefined}
                id={labelId}
                onChange={(event) => {
                  setLabel(event.target.value);
                }}
                size="sm"
                spellCheck={false}
                value={label}
              />
            </div>
            <Button
              disabled={working || label.trim().length === 0 || reserved}
              size="sm"
              type="submit"
            >
              Take tasks
            </Button>
          </div>
          {/* Off unless asked: anyone can write a public repository's issues. */}
          <PublicChoice checked={takesPublic} id={publicId} onChange={setTakesPublic} />
        </form>
      )}
      {read.intake == null && read.answer !== null && (
        <SourceReading reading={sourceReading(read.answer)} />
      )}
      {read.answer === null ? null : <IntakeAnswer answer={read.answer} githubApp={githubApp} />}
      {problem === null ? null : (
        <Text render={<p />} variant="error" role="alert">
          {problem}
        </Text>
      )}
    </li>
  );
}

/** HQ's answer as the intake was set: the webhook it made, or the URL and secret to paste. */
function IntakeAnswer({
  answer,
  githubApp,
}: {
  readonly answer: HqIntakeView;
  readonly githubApp: string | undefined;
}) {
  return (
    <div className="grid gap-1.5" data-zerops-surface="settings-intake-answer">
      <p className="text-caption text-foreground">{intakeAnswerLine(answer, githubApp)}</p>
      {answer.hook.kind === "paste" ? (
        <>
          <NamedCopyLine name="Payload URL" value={answer.webhookUrl} />
          <NamedCopyLine name="Secret" value={answer.hook.secret} />
          <Text render={<p />} variant="note">
            {answer.hook.why}
          </Text>
        </>
      ) : null}
    </div>
  );
}

// ── an application's channel, on Slack or Discord ───────────────────────────────────────────

export function AppChannelView({
  controls,
  source,
  choices,
  refusal,
}: {
  readonly controls: Controls<"hqAppSlack" | "hqAppDiscord">;
  readonly source: "slack" | "discord";
  readonly refusal?: ReturnType<typeof slackRefusal>;
  /** Slack's: the channels the bot is in, picked from; without them, an ID is typed. */
  readonly choices?: TaskSourceControls<"hqSlackChannels">;
}) {
  const { read, write, again } = controls;
  const [channelId, setChannelId] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const pickerId = useId();
  const approvalId = useId();
  const setting = read.setting;
  if (setting.state !== "known")
    return (
      <>
        <NotKnown onAgain={again} setting={setting} what="the project's channel" />
        <Problem read={read} />
      </>
    );
  const held = setting.held.channel;
  const form =
    choices === undefined
      ? ({ kind: "type", invite: null } as const)
      : slackChannelForm(choices.read.setting, typing);
  const busy = writeUnderWay(read.action);
  const take = (id: string) => {
    write({ kind: "channel", source, channelId: id });
  };
  return (
    <>
      {held !== null ? (
        <IntakeRoom>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text render={<p />} variant="note">
              {channelLine(held)}
            </Text>
            <Button
              disabled={busy}
              onClick={() => {
                write({ kind: "channel-stop", source, seen: held.channelId });
              }}
              size="sm"
              variant="ghost"
            >
              {pressWords(read.action, ["channel-stop"], "Stop")}
            </Button>
          </div>
          <SourceReading
            reading={{
              ...sourceReading(held, "channel", refusal),
              // Discord's choice under it says it.
              ...(source === "discord" ? { policy: null } : {}),
            }}
          />
          {source === "discord" && held.approval !== undefined ? (
            <div className="grid w-full max-w-96 gap-1.5">
              <Label htmlFor={approvalId}>Tasks from outside the team</Label>
              <Select
                disabled={busy}
                onValueChange={(next) => {
                  const choice = APPROVAL_CHOICES.find(({ value }) => value === next);
                  if (choice === undefined || choice.value === held.approval) return;
                  write({
                    kind: "channel",
                    source,
                    channelId: held.channelId,
                    approval: choice.value,
                  });
                }}
                value={held.approval}
              >
                <SelectTrigger id={approvalId} size="sm">
                  <SelectValue>
                    {APPROVAL_CHOICES.find(({ value }) => value === held.approval)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {APPROVAL_CHOICES.map((choice) => (
                    <SelectItem key={choice.value} value={choice.value}>
                      {choice.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <Text render={<p />} variant="note">
                A held task waits in Backlog until an owner or admin accepts or dismisses it.
              </Text>
            </div>
          ) : null}
        </IntakeRoom>
      ) : form.kind === "type" ? (
        <div className="grid gap-2">
          {form.invite === null ? null : (
            <p className="text-caption text-foreground">
              {form.invite}{" "}
              <InlineButton onClick={() => choices?.again()}>Check again</InlineButton>
            </p>
          )}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const typed = channelId.trim();
              if (typed.length === 0) return;
              take(typed);
            }}
          >
            <TextField
              label="Channel ID, from the channel's details"
              onChange={setChannelId}
              value={channelId}
              width="w-72"
            />
            <Button disabled={busy || channelId.trim().length === 0} size="sm" type="submit">
              {pressWords(read.action, ["channel"], "Take tasks")}
            </Button>
          </form>
          {typing ? (
            <Text render={<p />} variant="note">
              Or{" "}
              <InlineButton onClick={() => setTyping(false)}>
                choose from the bot's channels
              </InlineButton>
              .
            </Text>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-2">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (picked !== null) take(picked);
            }}
          >
            <div className="grid w-72 gap-1.5">
              <Label htmlFor={pickerId}>Channel</Label>
              <Select
                disabled={form.kind === "reading"}
                onValueChange={(next) => {
                  if (typeof next === "string") setPicked(next);
                }}
                value={picked}
              >
                <SelectTrigger aria-label="Slack channel" id={pickerId} size="sm">
                  <SelectValue>
                    {form.kind === "reading"
                      ? "Reading channels…"
                      : (() => {
                          const name = form.channels.find((channel) => channel.id === picked)?.name;
                          return name === undefined ? "Choose a channel" : `#${name}`;
                        })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {form.kind === "pick"
                    ? form.channels.map((channel) => (
                        <SelectItem key={channel.id} value={channel.id}>
                          {`#${channel.name}`}
                        </SelectItem>
                      ))
                    : null}
                </SelectPopup>
              </Select>
            </div>
            <Button disabled={busy || picked === null} size="sm" type="submit">
              {pressWords(read.action, ["channel"], "Take tasks")}
            </Button>
          </form>
          <Text render={<p />} variant="note">
            Not listed? Invite the bot to it, or{" "}
            <InlineButton onClick={() => setTyping(true)}>type its ID</InlineButton>.
          </Text>
        </div>
      )}
      <Problem read={read} />
    </>
  );
}

// ── webhooks ────────────────────────────────────────────────────────────────────────────────

export function AppWebhooksView({
  controls,
  name,
}: {
  readonly controls: Controls<"hqAppWebhooks">;
  readonly name: string;
}) {
  const { read, write, again } = controls;
  const [hookName, setHookName] = useState("");
  const own = useOwnWrite(read.action);
  const setting = read.setting;
  const busy = writeUnderWay(read.action);
  const { made, listed } = webhookDisplay(read);
  return (
    <>
      {setting.state !== "known" ? (
        <NotKnown onAgain={again} setting={setting} what="the project's webhooks" />
      ) : (
        <>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const typed = hookName.trim();
              if (typed.length === 0) return;
              own.send(() => setHookName(emptied(hookName)));
              write({ kind: "webhook-make", name: typed });
            }}
          >
            <TextField
              label={`${name}'s new webhook`}
              onChange={setHookName}
              value={hookName}
              width="w-56"
            />
            <Button disabled={busy || hookName.trim().length === 0} size="sm" type="submit">
              {pressWords(read.action, ["webhook-make"], "Make webhook")}
            </Button>
          </form>
          {made === null ? null : <WebhookMade view={made} listed={listed} />}
          {setting.held.length === 0 ? null : (
            <ul className="grid gap-1.5" data-zerops-surface="settings-webhooks-list">
              {setting.held.map((hook) => (
                <WebhookLine
                  busy={busy}
                  hook={hook}
                  key={hook.id}
                  onDelete={() => {
                    write({ kind: "webhook-delete", webhookId: hook.id });
                  }}
                />
              ))}
            </ul>
          )}
          <WebhookCall shown={made ?? setting.held[0]} />
        </>
      )}
      <Problem read={read} />
    </>
  );
}

function WebhookMade({ view, listed }: { readonly view: HqWebhookView; readonly listed: boolean }) {
  return (
    <div className="grid gap-1.5" data-zerops-surface="settings-webhook-made">
      <p className="text-caption text-foreground">
        {`${view.name} is made. Its secret is shown once: keep it where the caller signs with it.`}
      </p>
      {!listed && <SourceReading reading={sourceReading(view, "webhook")} />}
      <NamedCopyLine name="URL" value={view.url} />
      {view.secret === undefined ? null : <NamedCopyLine name="Secret" value={view.secret} />}
    </div>
  );
}

/**
 * How a caller signs a call (HQ's wire, mate-hq spec/automation.md S20a): `X-Mate-Timestamp`, Unix
 * seconds within 5 minutes of HQ's clock, and `X-Mate-Signature: sha256=<hex HMAC-SHA256 of
 * "<timestamp>.<raw body>">`, keyed with the webhook's secret. Drawn as a curl call to the webhook
 * just made (its secret filled in, while it is shown) or else the first one held.
 */
function webhookCallExample(url: string, secret: string | undefined): string {
  return [
    `SECRET='${secret ?? "<the secret shown when the webhook was made>"}'`,
    `BODY='{"title":"Checkout fails","body":"500 on /pay since 10:02"}'`,
    "TS=$(date +%s)",
    "# The signature is the HMAC-SHA256 of the timestamp, a dot and the body.",
    'SIG=$(printf \'%s.%s\' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed \'s/^.* //\')',
    `curl -X POST '${url}' \\`,
    "  -H 'Content-Type: application/json' \\",
    '  -H "X-Mate-Timestamp: $TS" \\',
    '  -H "X-Mate-Signature: sha256=$SIG" \\',
    '  -d "$BODY"',
  ].join("\n");
}

function WebhookCall({
  shown,
}: {
  /** The webhook just made, else the first held: its URL, and its secret while it is shown. */
  readonly shown: { readonly url: string; readonly secret?: string } | undefined;
}) {
  if (shown === undefined) return null;
  return (
    <div className="grid gap-1.5" data-zerops-surface="settings-webhook-call">
      <Text render={<p />} variant="note">
        A call signs its time and body with the secret; one more than 5 minutes off is refused.
      </Text>
      <CodeBlock copy="the call" wrap={false}>
        {webhookCallExample(shown.url, shown.secret)}
      </CodeBlock>
    </div>
  );
}

function WebhookLine({
  hook,
  busy,
  onDelete,
}: {
  readonly hook: HqWebhookView;
  readonly busy: boolean;
  readonly onDelete: () => void;
}) {
  return (
    <li className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-center gap-3">
        <span className="w-24 shrink-0 wrap-anywhere text-caption text-foreground">
          {hook.name}
        </span>
        <CopyLine className="flex-1" label={`${hook.name}'s URL`} value={hook.url} />
        <Button disabled={busy} onClick={onDelete} size="sm" variant="ghost">
          Delete
        </Button>
      </div>
      <SourceReading reading={sourceReading(hook, "webhook")} />
    </li>
  );
}

// ── schedules ───────────────────────────────────────────────────────────────────────────────

const DAY_CHOICES = [
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
  [0, "Sunday"],
] as const;
const EVERY_CHOICES = [
  ["day", "Every day"],
  ["weekday", "Every weekday"],
  ["week", "Every week"],
] as const;

export function AppSchedulesView({
  controls,
  name,
  initial,
  answeredBy,
  onAnswered,
}: {
  readonly controls: Controls<"hqAppSchedules">;
  readonly name: string;
  /** A schedule to start the form from: one a Mate proposed in its conversation. */
  readonly initial?: HqScheduleRequest | undefined;
  readonly answeredBy?: string | undefined;
  /** The card was answered and the form holds nothing unsent. */
  readonly onAnswered?: (() => void) | undefined;
}) {
  const { read, write, again } = controls;
  const setting = read.setting;
  const make: ComponentProps<typeof ScheduleForm>["onMake"] = (request) => {
    write({ kind: "schedule-make", request });
  };
  return (
    <>
      {setting.state !== "known" ? (
        <NotKnown
          onAgain={again}
          setting={setting}
          what="the project's schedules"
          template={<ScheduleForm action={{ kind: "idle" }} name={name} onMake={() => {}} />}
        />
      ) : (
        <>
          <ScheduleForm
            answeredBy={answeredBy}
            onAnswered={onAnswered}
            action={read.action}
            initial={initial}
            name={name}
            onMake={make}
          />
          {setting.held.length === 0 ? null : (
            <ul className="grid gap-1.5" data-zerops-surface="settings-schedules-list">
              {setting.held.map((schedule) => (
                <ScheduleLine
                  controls={controls}
                  key={schedule.id}
                  onDelete={() => {
                    write({ kind: "schedule-delete", scheduleId: schedule.id });
                  }}
                  schedule={schedule}
                />
              ))}
            </ul>
          )}
        </>
      )}
      <Problem read={read} />
    </>
  );
}

function ScheduleForm({
  name,
  action,
  onMake,
  initial,
  answeredBy,
  onAnswered,
}: {
  readonly name: string;
  readonly action: TaskSourceSettingValue<"hqAppSchedules">["action"];
  readonly onMake: (request: HqScheduleRequest) => void;
  readonly initial?: HqScheduleRequest | undefined;
  readonly answeredBy?: string | undefined;
  readonly onAnswered?: (() => void) | undefined;
}) {
  const [title, setTitle] = useState(initial?.name ?? "");
  const [brief, setBrief] = useState(initial?.brief ?? "");
  const [every, setEvery] = useState<HqScheduleRule["every"]>(initial?.rule.every ?? "week");
  const [day, setDay] = useState(initial?.rule.day ?? 1);
  const [at, setAt] = useState(initial?.rule.at ?? "09:00");
  const [timeZone, setTimeZone] = useState(() => initial?.rule.timeZone ?? hostTimeZone());
  const briefId = useId();
  const own = useOwnWrite(action);
  const busy = writeUnderWay(action);
  const typed = JSON.stringify([title, brief, every, day, at, timeZone]);
  // What HQ has or never lacked: the form as it opened, then as HQ accepted it from here. What it
  // refused, as when another admin answered first, stays here to copy.
  const [held, setHeld] = useState(typed);
  const nothingUnsent = answeredBy !== undefined && typed === held;
  const answered = useEffectEvent(() => onAnswered?.());
  useEffect(() => {
    if (nothingUnsent) answered();
  }, [nothingUnsent]);
  const ready =
    answeredBy === undefined &&
    !busy &&
    title.trim().length > 0 &&
    brief.trim().length > 0 &&
    /^([01]\d|2[0-3]):[0-5]\d$/u.test(at) &&
    timeZone.trim().length > 0;
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        own.send(() => {
          if (initial?.card) return setHeld(typed);
          setTitle(emptied(title));
          setBrief(emptied(brief));
        });
        onMake(
          scheduleFormRequest(
            {
              name: title.trim(),
              brief: brief.trim(),
              rule: {
                every,
                ...(every === "week" ? { day } : {}),
                at,
                timeZone: timeZone.trim(),
              },
            },
            initial,
          ),
        );
      }}
    >
      {/* From the top, so the names keep one line where a field is taller than the next. */}
      <div className="flex flex-wrap items-start gap-2">
        <TextField
          label={`${name}'s new schedule`}
          onChange={setTitle}
          value={title}
          width="w-48"
        />
        <div className="grid w-36 gap-1.5">
          <Label>Repeats</Label>
          <Select
            onValueChange={(next) => {
              if (next === "day" || next === "weekday" || next === "week") setEvery(next);
            }}
            value={every}
          >
            <SelectTrigger aria-label="Repeats" size="sm">
              <SelectValue>{EVERY_CHOICES.find(([value]) => value === every)?.[1]}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {EVERY_CHOICES.map(([value, words]) => (
                <SelectItem key={value} value={value}>
                  {words}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        {/* Always in its place: choosing how often never moves the fields after it. */}
        <div className="grid w-36 gap-1.5">
          <Label>On</Label>
          <Select
            disabled={every !== "week"}
            onValueChange={(next) => {
              if (typeof next === "number") setDay(next);
            }}
            value={day}
          >
            <SelectTrigger aria-label="On" size="sm">
              <SelectValue>
                {every === "week"
                  ? DAY_CHOICES.find(([value]) => value === day)?.[1]
                  : every === "day"
                    ? "Each day"
                    : "Mon–Fri"}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {DAY_CHOICES.map(([value, words]) => (
                <SelectItem key={value} value={value}>
                  {words}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <TimeField onChange={setAt} value={at} />
        <TextField label="Time zone" onChange={setTimeZone} value={timeZone} width="w-40" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={briefId}>Brief</Label>
        <Textarea
          id={briefId}
          onChange={(event) => {
            setBrief(event.target.value);
          }}
          placeholder="Update the dependencies, check the build, and open a change."
          size="sm"
          value={brief}
        />
      </div>
      {answeredBy === undefined ? (
        <div className="flex justify-end">
          <Button disabled={!ready} size="sm" type="submit">
            {pressWords(action, ["schedule-make"], "Add schedule")}
          </Button>
        </div>
      ) : (
        <Text render={<p />} role="status" variant="note">
          {`${answeredBy} already added this schedule. Your changes aren't in it.`}
        </Text>
      )}
    </form>
  );
}

function TimeField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid w-28 gap-1.5">
      <Label htmlFor={id}>At</Label>
      <Input
        id={id}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        size="sm"
        type="time"
        value={value}
      />
    </div>
  );
}

export function ScheduleDetails({
  schedule,
  controls,
  named = false,
}: {
  readonly schedule: HqScheduleView;
  /** Its name over it, where nothing else says it. */
  readonly named?: boolean;
  readonly controls: Controls<"hqAppSchedules">;
}) {
  const { setting, action } = controls.read;
  const adopting = action.scheduleId === schedule.id && writeUnderWay(action);
  const offer =
    setting.state === "known" && !setting.stale && (!setting.checking || adopting)
      ? schedule.may?.find(({ act }) => act === "adopt")
      : undefined;
  return (
    <div className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
      {named && <Text variant="label">{schedule.name}</Text>}
      <Text variant="note">{scheduleLine(schedule.rule)}</Text>
      <ScheduleBrief text={schedule.brief} />
      <SourceReading reading={scheduleReading(schedule)} />
      {offer && (
        <Button
          className="justify-self-start"
          disabled={writeUnderWay(action)}
          size="sm"
          variant="secondary"
          onClick={() =>
            controls.write({ kind: "schedule-adopt", scheduleId: schedule.id, basis: offer.basis })
          }
        >
          {adopting ? workingWords("schedule-adopt") : "Run it in my name"}
        </Button>
      )}
    </div>
  );
}

function ScheduleLine({
  schedule,
  controls,
  onDelete,
}: {
  readonly schedule: ComponentProps<typeof ScheduleDetails>["schedule"];
  readonly controls: Controls<"hqAppSchedules">;
  readonly onDelete: () => void;
}) {
  return (
    <li className="flex min-w-0 items-center gap-2">
      <ScheduleDetails named schedule={schedule} controls={controls} />
      <Button
        disabled={writeUnderWay(controls.read.action)}
        onClick={onDelete}
        size="sm"
        variant="ghost"
      >
        Delete
      </Button>
    </li>
  );
}
