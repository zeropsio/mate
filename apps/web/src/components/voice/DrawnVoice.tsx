/**
 * Voice for a whole organization or for one person, as a drawing to press through: no key leaves
 * the page, a save is a timer, the call is the recorded one.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";

import { DrawnBox, DrawnCallBox, NOVA } from "~/components/chat/call/DrawnCall";
import { ConfirmDialogHost } from "~/components/ConfirmDialogHost";
import { SettingsBarView } from "~/components/settings/SettingsBar";
import { SettingsPageContainer } from "~/components/settings/settingsLayout";
import { SettingsChoice, SettingsViews } from "~/components/settings/settingsParts";
import type {
  SettingsPage,
  SettingsPagePath,
  SettingsRoomId,
} from "~/components/settings/settingsRooms";
import { InlineButton } from "~/components/ui/button";
import { MessageBubble } from "~/components/ui/message-bubble";
import { Text } from "~/components/ui/text";
import { VoicePick, type VoiceKeyDraft } from "./voiceFields";
import { ORGANIZATION_VOICE, organizationVoiceLink, YOUR_VOICE } from "./voicePlaces";
import {
  askForShared,
  VoiceCard,
  VoiceCardSurface,
  type VoiceKeyFor,
  VoiceLine,
} from "./VoiceSetUp";
import { MediaKeys, type MediaKeysProps } from "./MediaKeys";
import { YourVoice } from "./VoiceSettings";
import {
  adminNames,
  adminsTold,
  voiceTroubleWords,
  voicePayer,
  type VoiceStanding,
  voiceTrouble,
  type VoiceAsk,
  voiceAskWords,
} from "~/zerops/voice/voiceStanding";
import { VoiceUsage } from "./VoiceUsage";
import type { VoiceCalls, VoiceSplit } from "~/zerops/voice/voiceUsage.logic";
import { VoiceAskWait, VoiceKeyWait } from "./VoiceWaits";
import { WaitsCard } from "~/components/zerops/projects/ProjectCards";
import { MateFace, PersonAvatar } from "~/components/zerops/primitives";
import { CARD_ROW, RAIL } from "~/components/zerops/projects/overviewLayout";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { usePlayedCall } from "~/zerops/voice/call/played/usePlayedCall";
import {
  type SpokenLanguage,
  VOICE_SOUNDS,
  voiceMend,
  type VoiceWords,
} from "~/zerops/voice/voice.logic";

type Viewer = "jana" | "eva";
type Place = "chat" | "needs-you" | "you" | "organization" | "usage" | "mate" | "panel";

export interface VoiceWorld {
  readonly viewer: Viewer;
  readonly place: Place;
  readonly organization: string;
  readonly alone: boolean;
  readonly shared: VoiceStanding["shared"];
  readonly own: Partial<Record<Viewer, NonNullable<VoiceStanding["own"]>>>;
  /** Eva's ask to the admins. */
  readonly ask: VoiceAsk | null;
  /** Who else asked. */
  readonly alsoAsking: ReadonlyArray<string>;
  /** Who has had their first call, and the language they said. */
  readonly met: ReadonlyArray<Viewer>;
}

const NAMES: Readonly<Record<Viewer, string>> = { jana: "Jana", eva: "Eva" };

const START: VoiceWorld = {
  viewer: "jana",
  place: "chat",
  organization: "Acme",
  alone: false,
  shared: null,
  own: {},
  ask: null,
  alsoAsking: [],
  met: [],
};
const TODAY = "Dec 27";

type RoomPages = Readonly<Record<SettingsRoomId, ReadonlyArray<SettingsPage>>>;

/** Both rooms' pages; a member has neither the bill, the activity nor voice for everyone. */
const roomPages = ({ organization, you }: RoomPages, admin: boolean): RoomPages => ({
  organization: admin
    ? organization
    : organization.filter(
        ({ to }) =>
          to !== "/settings/billing" && to !== "/settings/activity" && to !== ORGANIZATION_VOICE,
      ),
  you,
});

/** Where a press on a link leads in the drawing. */
const PLACES: Readonly<Record<string, Place>> = {
  [ORGANIZATION_VOICE]: "organization",
  [YOUR_VOICE]: "you",
  "/usage": "usage",
};

const DAYS = Array.from({ length: 27 }, (_, at) => `2026-12-${String(at + 1).padStart(2, "0")}`);
const A_MINUTE = 0.05;
const TOKENS_A_DOLLAR = 2_026_000 / 3.4;
const CHIEF_NAME = "Jana’s Chief Mate";
const CHIEF = { mateName: CHIEF_NAME, tint: "slate", shape: "squircle" } as const;

const of =
  (project: string | null, mate: string, person: string) =>
  ([day, minutes, calls, modelUsd]: readonly [number, number, number, number]): VoiceCalls => ({
    day: DAYS[day - 1]!,
    project,
    mate,
    person,
    minutes,
    calls,
    voiceUsd: minutes * A_MINUTE,
    modelUsd,
    tokens: modelUsd * TOKENS_A_DOLLAR,
  });

/** December in Acme: 300 minutes, 24 calls, $15.00 of voice and $3.40 of model requests. */
const EVAS: ReadonlyArray<VoiceCalls> = (
  [
    [3, 8, 1, 0.1],
    [10, 17, 2, 0.2],
    [18, 15, 1, 0.35],
    [19, 20, 1, 0.15],
    [23, 10, 1, 0.1],
  ] as const
).map(of("Shop", "Iris", "Eva"));
const ACMES: ReadonlyArray<VoiceCalls> = [
  ...(
    [
      [2, 12, 1, 0.15],
      [5, 14, 1, 0.18],
      [9, 18, 1, 0.2],
      [12, 10, 1, 0.1],
      [18, 30, 2, 0.7],
      [22, 14, 1, 0.1],
      [26, 12, 1, 0.07],
    ] as const
  ).map(of("Shop", "Nova", "Jana")),
  ...EVAS,
  ...(
    [
      [4, 10, 1, 0.1],
      [8, 16, 1, 0.2],
      [11, 14, 2, 0.15],
      [16, 12, 1, 0.15],
      [18, 15, 1, 0.15],
      [23, 13, 1, 0.15],
      [26, 10, 1, 0.1],
    ] as const
  ).map(of("Docs", "Milo", "Tom")),
  ...(
    [
      [15, 18, 1, 0],
      [22, 12, 1, 0],
    ] as const
  ).map(of(null, CHIEF_NAME, "Jana")),
];
const EVAS_OWN: ReadonlyArray<VoiceCalls> = ([[2, 7, 1, 0.08]] as const)
  .map(of("Shop", "Iris", "Eva"))
  .map((calls) => ({ ...calls, payer: "own" }));

const FACES = {
  Nova: { tint: "sky", shape: "pick" },
  Iris: { tint: "coral", shape: "pentagon" },
  Milo: { tint: "olive", shape: "clover" },
} as const;

const partLead = (name: string, by: VoiceSplit): ReactNode => {
  if (by === "person") return <PersonAvatar name={name} picture={null} size={24} />;
  if (by === "project") return undefined;
  const face = name in FACES ? FACES[name as keyof typeof FACES] : undefined;
  return <MateFace mark={face === undefined} size={24} state="idle" {...(face ?? CHIEF)} />;
};

const VIEWS = [
  { value: "cost", label: "Cost" },
  { value: "tokens", label: "Tokens" },
  { value: "voice", label: "Voice" },
  { value: "limits", label: "Limits" },
] as const;
const nothing = () => {};

const CONVERSATION = (
  <>
    <div className="flex justify-end">
      <MessageBubble className="max-w-4/5">Add a search to the orders page.</MessageBubble>
    </div>
    <p className="text-prose text-foreground">
      Done. The orders page finds an order by its number, a customer’s name or an email.
    </p>
  </>
);

export interface DrawnVoiceProps {
  readonly world?: Partial<VoiceWorld>;
  /** The strip that changes who looks and where: only to press through. */
  readonly walk?: boolean;
  readonly cardOpen?: boolean;
  readonly draft?: VoiceKeyDraft;
  readonly ownOpen?: boolean;
  readonly formOpen?: boolean;
  readonly chief?: boolean;
  readonly calling?: boolean;
  /** Eva hears over the box that voice is on. */
  readonly told?: boolean;
  /** Her key in another organization. */
  readonly elsewhere?: string;
  readonly several?: boolean;
  readonly usage?: Pick<
    Parameters<typeof VoiceUsage>[0],
    "initialDay" | "initialSplit" | "detailsOpen"
  >;
}

/** The surfaces around voice, drawn from their own pages' fixtures. */
export interface AroundVoice {
  readonly pages: RoomPages;
  readonly mate: (voice: ReactNode) => ReactNode;
  readonly panel: (panel: {
    readonly pages: RoomPages;
    readonly current: SettingsPagePath;
  }) => ReactNode;
}

const LISTENS = { link: "live", greeted: true, turn: "you" } as const;

/** The drawing's one OpenAI key paying for calls, as Settings › Voice and pictures shows it. */
const drawnKeys = (
  key: { readonly by: string; readonly on: string; readonly trouble?: unknown } | null,
  mine: boolean,
): MediaKeysProps["keys"] =>
  key === null
    ? {}
    : {
        openai: {
          giver: { name: key.by, me: mine },
          on: key.on,
          pays: ["calls"],
          month: { spentUsd: 18.4, limitUsd: 50 },
        },
      };

/** The page swaps states in place: each one starts from its own world. */
export const DrawnVoice = ({
  around,
  ...props
}: DrawnVoiceProps & { readonly around: AroundVoice }) => (
  <VoiceDrawing around={around} key={JSON.stringify(props)} {...props} />
);

function VoiceDrawing({
  around,
  world: at,
  walk = false,
  ...shown
}: DrawnVoiceProps & { readonly around: AroundVoice }) {
  const [world, setWorld] = useState<VoiceWorld>({ ...START, ...at });
  const [language, setLanguage] = useState<SpokenLanguage>("cs");
  const [sound, setSound] = useState<(typeof VOICE_SOUNDS)[number]["value"]>("vesper");
  const [heard, setHeard] = useState(shown.told !== true);
  const { viewer, place, organization, ask } = world;
  const admin = viewer === "jana";
  const pages = roomPages(around.pages, admin);
  const standing: VoiceStanding = {
    organization,
    admins: ["Jana", "Petr"],
    admin,
    alone: world.alone,
    shared: world.shared,
    own: world.own[viewer] ?? null,
  };
  const asking = [...(ask?.state === "asked" ? ["Eva"] : []), ...world.alsoAsking];
  const change = (next: Partial<VoiceWorld>) => setWorld((before) => ({ ...before, ...next }));
  const go = (to: Place) => change({ place: to });

  const save = async (key: string, who: VoiceKeyFor): Promise<VoiceWords | null> => {
    await new Promise((resolve) => setTimeout(resolve, 900));
    if (key.startsWith("x"))
      return { text: "OpenAI refused this key. Check that you copied all of it." };
    if (who === "everyone") {
      if (ask?.state === "asked") setHeard(false);
      change({ shared: { by: NAMES[viewer], on: TODAY }, ask: null, alsoAsking: [] });
    } else setWorld((before) => ({ ...before, own: { ...before.own, [viewer]: {} } }));
    return null;
  };
  const dropOwn = () =>
    setWorld(({ own, ...before }) => ({
      ...before,
      own: Object.fromEntries(Object.entries(own).filter(([whose]) => whose !== viewer)),
    }));
  const askNow = () => change({ ask: { state: "asked", at: "today at 14:05" } });

  const settings = (room: "organization" | "you", current: SettingsPagePath, page: ReactNode) => (
    <>
      <SettingsBarView
        current={current}
        homes={{
          organization: admin ? ORGANIZATION_VOICE : "/settings/team",
          you: YOUR_VOICE,
        }}
        organization={organization}
        organizationPicture={null}
        pages={pages[room]}
        person={{ name: NAMES[viewer], picture: null }}
        room={room}
        viewOnly={false}
      />
      {page}
    </>
  );

  const places: Readonly<Record<Place, () => ReactNode>> = {
    chat: () => (
      <Chat
        {...shown}
        ask={ask}
        key={viewer}
        language={language}
        met={world.met.includes(viewer)}
        news={!heard && !admin && voicePayer(standing) === "shared"}
        onAsk={askNow}
        onLanguage={setLanguage}
        onMet={() => {
          if (!admin) setHeard(true);
          setWorld((before) => ({ ...before, met: [...before.met, viewer] }));
        }}
        onSave={save}
        onSettings={() => go("you")}
        onTakeBack={() => change({ ask: null })}
        onUseShared={dropOwn}
        standing={standing}
      />
    ),
    "needs-you": () => (
      <div className="flex-1 overflow-y-auto px-4 pt-6 sm:px-6">
        <div className={RAIL}>
          <div className={CARD_ROW} role="list">
            {admin && (asking.length > 0 || world.shared?.trouble !== undefined) ? (
              <WaitsCard
                name={organization}
                waits={[
                  ...(world.shared !== null || asking.length === 0
                    ? []
                    : [
                        {
                          key: "voice-ask",
                          row: (
                            <VoiceAskWait
                              face={<PersonAvatar name={asking[0]!} picture={null} size={24} />}
                              names={asking}
                              onNotNow={() =>
                                change({
                                  ask: { state: "not-now", by: "Jana", on: TODAY },
                                  alsoAsking: [],
                                })
                              }
                              organizationPage={organizationVoiceLink}
                              waitKey="voice-ask"
                            />
                          ),
                        },
                      ]),
                  ...(world.shared?.trouble === undefined
                    ? []
                    : [
                        {
                          key: "voice-key",
                          row: (
                            <VoiceKeyWait
                              organization={organization}
                              organizationPage={organizationVoiceLink}
                              trouble={world.shared.trouble}
                              waitKey="voice-key"
                            />
                          ),
                        },
                      ]),
                ]}
              />
            ) : (
              <Text variant="description">
                Nothing needs {NAMES[viewer]}
                {admin
                  ? ". Ask for voice as Eva and it stands here."
                  : ": voice asks go to admins."}
              </Text>
            )}
          </div>
        </div>
      </div>
    ),
    you: () =>
      settings(
        "you",
        YOUR_VOICE,
        <SettingsPageContainer>
          <MediaKeys
            keys={drawnKeys(
              world.own[viewer] === undefined ? null : { by: NAMES[viewer], on: TODAY },
              true,
            )}
            onLimit={nothing}
            onPays={nothing}
            onRemove={dropOwn}
            onSave={(_, key) => save(key, "me")}
            organization={organization}
            whose="own"
            {...(shown.formOpen === true ? { formOpen: { provider: "openai" as const } } : {})}
          />
          <YourVoice
            key={viewer}
            language={language}
            onLanguage={setLanguage}
            organization={organization}
            several={shown.several}
          />
        </SettingsPageContainer>,
      ),
    organization: () =>
      settings(
        "organization",
        ORGANIZATION_VOICE,
        admin ? (
          <SettingsPageContainer>
            {asking.length === 0 ? null : (
              <Text className="px-3" render={<p />} variant="description">
                {voiceAskWords(asking)}
              </Text>
            )}
            <MediaKeys
              keys={drawnKeys(world.shared, admin)}
              onLimit={nothing}
              onPays={nothing}
              onRemove={() => change({ shared: null })}
              onSave={(_, key) => save(key, "everyone")}
              organization={organization}
              whose="organization"
              {...(shown.formOpen === true ? { formOpen: { provider: "openai" as const } } : {})}
            />
          </SettingsPageContainer>
        ) : (
          <SettingsPageContainer>
            <Text variant="description">Only Owners and Admins have this page.</Text>
          </SettingsPageContainer>
        ),
      ),
    usage: () =>
      settings(
        "organization",
        "/usage",
        <SettingsPageContainer>
          <SettingsViews label="Usage metric" onChange={nothing} value="voice" views={VIEWS}>
            <SettingsChoice
              label="Usage period"
              onChange={nothing}
              options={[{ value: "month", label: "December" }]}
              value="month"
            />
          </SettingsViews>
          {admin ? (
            <VoiceUsage
              {...shown.usage}
              calls={ACMES}
              days={DAYS}
              lead={partLead}
              month="December"
              tokens={{ input: 1_940_000, cached: 1_210_000, output: 86_000 }}
              unfinished={2}
            />
          ) : (
            <VoiceUsage
              {...shown.usage}
              calls={[...EVAS, ...EVAS_OWN]}
              days={DAYS}
              lead={partLead}
              month="December"
              organization={organization}
              tokens={{ input: 563_000, cached: 340_000, output: 21_000 }}
              unfinished={0}
            />
          )}
        </SettingsPageContainer>,
      ),
    mate: () =>
      around.mate(
        voicePayer(standing) === null ? undefined : (
          <VoicePick choices={VOICE_SOUNDS} name="Nova’s voice" onPick={setSound} value={sound} />
        ),
      ),
    panel: () => <OpenPanel>{around.panel({ pages, current: YOUR_VOICE })}</OpenPanel>,
  };

  return (
    // Links lead inside the drawing; an address outside opens as it would.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
    <div
      className="flex min-h-0 flex-1 flex-col"
      onClickCapture={(event) => {
        const link = event.target instanceof Element ? event.target.closest("a") : null;
        if (link === null || link.target === "_blank") return;
        event.preventDefault();
        event.stopPropagation();
        const to = PLACES[link.pathname];
        if (to !== undefined) go(to);
      }}
    >
      {walk ? (
        <Strip go={go} place={place} setViewer={(who) => change({ viewer: who })} viewer={viewer} />
      ) : null}
      {places[place]()}
      <ConfirmDialogHost />
    </div>
  );
}

/** The person's half of the capsule pressed, so the drawing shows what it opens. */
function OpenPanel({ children }: { readonly children: ReactNode }) {
  const held = useRef<HTMLDivElement>(null);
  useEffect(() => {
    held.current?.querySelector<HTMLElement>("button[aria-haspopup]")?.click();
    // The panel's first control takes the focus, and its tooltip would cover the drawing.
    const quiet = setTimeout(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }, 200);
    return () => clearTimeout(quiet);
  }, []);
  return (
    <div className="max-w-80 p-3" ref={held}>
      {children}
    </div>
  );
}

const WALK_PLACES: ReadonlyArray<{ readonly value: Place; readonly label: string }> = [
  { value: "chat", label: "Conversation" },
  { value: "needs-you", label: "Needs you" },
  { value: "you", label: "You › Voice" },
  { value: "organization", label: "Organization › Voice" },
  { value: "usage", label: "Usage › Voice" },
  { value: "mate", label: "Mate" },
];
const WALKERS = [
  { value: "jana", label: "Jana, an admin" },
  { value: "eva", label: "Eva, a member" },
] as const;

/** Not the app: who looks and where, to press through the drawing. */
function Strip({
  viewer,
  place,
  setViewer,
  go,
}: {
  readonly viewer: Viewer;
  readonly place: Place;
  readonly setViewer: (viewer: Viewer) => void;
  readonly go: (place: Place) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-dashed border-border bg-muted/40 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <SettingsChoice label="Who looks" onChange={setViewer} options={WALKERS} value={viewer} />
        <span className="flex flex-wrap gap-x-3 gap-y-1 text-body">
          {WALK_PLACES.map(({ value, label }) => (
            <InlineButton
              aria-current={value === place ? "page" : undefined}
              key={value}
              onClick={() => go(value)}
              tone={value === place ? "plain" : "muted"}
            >
              {label}
            </InlineButton>
          ))}
        </span>
      </div>
      <Text variant="note">
        A drawing: nothing leaves this page. Type anything as the key; one that starts with x is
        refused. The call is a recording.
      </Text>
    </div>
  );
}

function Chat({
  standing,
  ask,
  language,
  met,
  news,
  onAsk,
  onLanguage,
  onMet,
  onSave,
  onSettings,
  onTakeBack,
  onUseShared,
  cardOpen = false,
  draft,
  ownOpen,
  chief = false,
  calling = false,
}: Pick<
  Parameters<typeof VoiceCard>[0],
  | "standing"
  | "ask"
  | "language"
  | "onAsk"
  | "onLanguage"
  | "onSave"
  | "onSettings"
  | "onTakeBack"
  | "onUseShared"
> &
  Omit<DrawnVoiceProps, "world" | "walk"> & {
    readonly met: boolean;
    readonly news: boolean;
    readonly onMet: () => void;
  }) {
  const mate = chief ? CHIEF : NOVA;
  const { mateName } = mate;
  const { session, words, sent, start, again } = usePlayedCall(mate);
  const [open, setOpen] = useState(cardOpen);
  const phone = useRef<HTMLSpanElement>(null);
  const narrow = useMediaQuery("max-sm");
  const trouble = voiceTrouble(standing);
  const ready = voicePayer(standing) !== null && trouble === undefined && met;
  const call = () => {
    setOpen(false);
    onMet();
    const at = phone.current?.getBoundingClientRect();
    start(at === undefined ? 0 : at.left + at.width / 2);
  };
  const names = adminNames(standing);
  const mends = standing.own !== null || standing.admin;
  const line =
    trouble !== undefined ? (
      <VoiceLine
        failed
        press={
          <InlineButton onClick={() => setOpen(true)}>
            {mends ? (voiceMend(trouble)?.does ?? "Replace it") : "Use your own key"}
          </InlineButton>
        }
      >
        {`${voiceTroubleWords(standing, trouble)}${mends ? "" : ` ${adminsTold(standing)}`}`}
      </VoiceLine>
    ) : news ? (
      <VoiceLine press={<InlineButton onClick={() => setOpen(true)}>Call {mateName}</InlineButton>}>
        {`${standing.shared?.by ?? names} turned on voice for everyone in ${standing.organization}.`}
      </VoiceLine>
    ) : undefined;

  if (calling)
    return (
      <div className="flex min-h-0 flex-1 flex-col justify-end px-3 pb-3 sm:px-5 sm:pb-4">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-1">{CONVERSATION}</div>
        <div className="mx-auto w-full max-w-3xl">
          <DrawnCallBox call={LISTENS} folded={narrow} voices={{ you: 0.7 }} />
        </div>
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-end px-3 pb-3 sm:px-5 sm:pb-4">
      <DrawnBox
        above={sent.length === 0 ? CONVERSATION : undefined}
        call={session?.call ?? null}
        entryAs={(entry) => (
          <span className="flex" ref={phone}>
            {entry}
          </span>
        )}
        folded={narrow}
        from={session?.from ?? null}
        line={line}
        mate={mate}
        onCall={() => (ready ? call() : setOpen(!open))}
        onEnd={() => session?.end()}
        onMute={(muted) => session?.mute(muted)}
        onPress={again}
        sent={sent}
        sound={session ?? STILL}
        words={words}
      />
      <VoiceCardSurface
        anchor={phone}
        label={`Talk with ${mateName}`}
        onOpenChange={setOpen}
        open={open}
      >
        <VoiceCard
          ask={ask}
          chief={chief}
          draft={draft}
          language={language}
          mateName={mateName}
          onAsk={onAsk}
          onCall={call}
          onLanguage={onLanguage}
          onSave={async (key, who) => {
            const refused = await onSave(key, who);
            if (refused === null) call();
            return refused;
          }}
          onSettings={onSettings}
          onTakeBack={onTakeBack}
          onUseShared={() => {
            setOpen(false);
            void askForShared(standing.organization).then((yes) => {
              if (yes) onUseShared();
            });
          }}
          ownOpen={ownOpen}
          standing={standing}
        />
      </VoiceCardSurface>
    </div>
  );
}

const STILL = {
  levels: () => ({ you: 0, mate: 0, open: 0, spread: 0.4 }),
  onSound: () => nothing,
};
