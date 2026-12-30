/**
 * Voice set up where it is wanted: the card at the message box's phone, asking only for what is
 * missing, and the line over the box that says what changed or broke. Opening it spends nothing
 * and listens to nothing; the call begins with the press that names it.
 */
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Label } from "~/components/ui/label";
import { Popover, PopoverPopup } from "~/components/ui/popover";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Sheet, SheetPanel, SheetPopup } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { askConfirm } from "~/confirmDialog";
import {
  checkEnds,
  type SpokenLanguage,
  SPOKEN_LANGUAGES,
  voiceMend,
  type VoiceWords,
} from "~/zerops/voice/voice.logic";

import { useVoiceKeyDraft, type VoiceKeyDraft, VoiceKeyField, VoicePick } from "./voiceFields";
import {
  adminNames,
  adminsTold,
  voiceTroubleWords,
  voicePayer,
  type VoiceStanding,
  voiceTrouble,
  type VoiceAsk,
} from "~/zerops/voice/voiceStanding";

/** Who a key is for: everybody in the organization, or the person who types it. */
export type VoiceKeyFor = "everyone" | "me";

export interface VoiceCardProps {
  readonly mateName: string;
  readonly chief?: boolean;
  readonly standing: VoiceStanding;
  readonly ask: VoiceAsk | null;
  readonly language: SpokenLanguage;
  readonly onLanguage: (language: SpokenLanguage) => void;
  /** Tries the key and keeps it; null once it is kept, else why it was not. */
  readonly onSave: (key: string, who: VoiceKeyFor) => Promise<VoiceWords | null>;
  readonly onCall: () => void;
  readonly onAsk: () => void;
  readonly onTakeBack: () => void;
  /** Asks first (`askForShared`), with the card closed: it would stand over the question. */
  readonly onUseShared: () => void;
  readonly onSettings: () => void;
  readonly draft?: VoiceKeyDraft | undefined;
  /** The member's own key form is open. */
  readonly ownOpen?: boolean | undefined;
}

/** Leaving one's own key for the organization's moves the bill, so it is asked first. */
export const askForShared = (organization: string): Promise<boolean> =>
  askConfirm({
    title: `Use ${organization}’s key?`,
    description: `${organization} pays from your next call, and its admins see how long you talk. Your own key is removed, and a call on it ends.`,
    confirm: `Use ${organization}’s`,
    tone: "primary",
  });

function UseShared({ standing, onUseShared }: Pick<VoiceCardProps, "standing" | "onUseShared">) {
  const { organization, own, shared } = standing;
  return own === null || shared === null || shared.trouble !== undefined ? null : (
    <Button onClick={onUseShared} size="sm" variant="ghost">
      Use {organization}’s
    </Button>
  );
}

/** What a call sends away, whole behind its one sentence. */
export function VoiceLeaves({ mateName }: { readonly mateName?: string }) {
  return (
    <Collapsible>
      <Text render={<p />} variant="note">
        Your voice and the conversation go to OpenAI, outside the EU.{" "}
        <CollapsibleTrigger render={<InlineButton tone="muted" />}>
          What exactly
          <ChevronDownIcon
            aria-hidden="true"
            className="transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180"
          />
        </CollapsibleTrigger>
      </Text>
      <CollapsiblePanel>
        <Text className="pt-1.5" render={<p />} variant="note">
          The conversation’s messages, results and questions, names from the project and how{" "}
          {mateName ?? "the Mate"} is set to be. Passwords Mate recognises are hidden; one written
          another way can get through. Mate keeps none of the sound.
        </Text>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function CardHead({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Text render={<h2 />} variant="heading">
        {title}
      </Text>
      <Text render={<p />} variant="description">
        {children}
      </Text>
    </div>
  );
}

const CardPresses = ({ children }: { readonly children: ReactNode }) => (
  <div className="flex flex-wrap justify-end gap-2">{children}</div>
);

function LanguageField({
  language,
  onLanguage,
  disabled = false,
}: Pick<VoiceCardProps, "language" | "onLanguage"> & { readonly disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id}>You speak</Label>
      <span className="w-44">
        <VoicePick
          choices={SPOKEN_LANGUAGES}
          disabled={disabled}
          id={id}
          onPick={onLanguage}
          value={language}
        />
      </span>
    </div>
  );
}

const whatItDoes = (mateName: string, chief: boolean) =>
  chief
    ? `Say what you want done. ${mateName} gives it to the right Mate and tells you how it goes.`
    : `Say what you want done. ${mateName} does it and tells you how it goes.`;

/** The key, whose it is and the language, in one step that ends in the call. */
function KeyCard({
  who: fixed,
  title,
  lead,
  foot,
  ...card
}: VoiceCardProps & {
  /** Whose key it is, where it is not asked. */
  readonly who: VoiceKeyFor | undefined;
  readonly title: string;
  readonly lead: ReactNode;
  readonly foot?: ReactNode;
}) {
  const { standing, language } = card;
  const draft = useVoiceKeyDraft(card.draft);
  const [chosen, setChosen] = useState<VoiceKeyFor>("everyone");
  const who = fixed ?? chosen;
  const whoId = useId();
  return (
    <form
      className="flex flex-col gap-4"
      data-voice-card="key"
      onSubmit={(event) => {
        event.preventDefault();
        // The card stands in the message box's own form, which would send its draft.
        event.stopPropagation();
        void draft.save((key) => card.onSave(key, who));
      }}
    >
      <CardHead title={title}>{lead}</CardHead>
      <VoiceKeyField draft={draft} />
      {fixed !== undefined ? null : (
        <div className="grid gap-1">
          <Label id={whoId}>Who uses it</Label>
          <RadioGroup
            aria-labelledby={whoId}
            className="-mx-2"
            disabled={draft.checking}
            layout="list"
            onValueChange={(value) => setChosen(value === "me" ? "me" : "everyone")}
            value={chosen}
          >
            <RadioRow
              line="Each with their own Mates, on this key."
              lineWraps
              size="xs"
              title={`Everyone in ${standing.organization}`}
              value="everyone"
            />
            <RadioRow
              line="With your own Mates. Nobody else sees the key is there."
              lineWraps
              size="xs"
              title="Only you"
              value="me"
            />
          </RadioGroup>
        </div>
      )}
      <LanguageField disabled={draft.checking} language={language} onLanguage={card.onLanguage} />
      <div className="grid gap-1">
        <Text render={<p />} variant="note">
          OpenAI bills the key: 3 to 5 dollars for an hour of a call.
        </Text>
        <VoiceLeaves mateName={card.mateName} />
      </div>
      <CardPresses>
        {foot}
        <Button
          disabled={draft.checking || draft.typed.trim().length === 0}
          size="sm"
          type="submit"
          variant="primary"
        >
          {draft.checking ? (
            <>
              <Spinner className="size-3.5" />
              Checking…
            </>
          ) : (
            "Save and call"
          )}
        </Button>
      </CardPresses>
    </form>
  );
}

/** Nobody has turned voice on and the person cannot: they ask, or bring a key of their own. */
function AskCard({
  onOwn,
  ...card
}: VoiceCardProps & {
  readonly onOwn: () => void;
}) {
  const { standing, ask } = card;
  const names = adminNames(standing);
  const waits = ask?.state === "asked";
  return (
    <div className="flex flex-col gap-4" data-voice-card="ask">
      <CardHead title={`Talk with ${card.mateName}`}>
        {whatItDoes(card.mateName, card.chief === true)}
      </CardHead>
      <Text render={<p />} variant="description">
        {ask === null
          ? `Voice isn’t on in ${standing.organization} yet. ${names} can turn it on for everyone.`
          : ask.state === "asked"
            ? `You asked ${names} ${ask.at}. You’ll see it here once voice is on.`
            : `${ask.by} said not now on ${ask.on}. You can still use your own key.`}
      </Text>
      <CardPresses>
        {waits ? (
          <Button onClick={card.onTakeBack} size="sm" variant="ghost">
            Take back
          </Button>
        ) : null}
        <Button onClick={onOwn} size="sm" variant={ask === null ? "ghost" : "secondary"}>
          Use your own key
        </Button>
        {ask === null ? (
          <Button onClick={card.onAsk} size="sm" variant="primary">
            Ask {names}
          </Button>
        ) : waits ? null : (
          <Button onClick={card.onAsk} size="sm" variant="ghost">
            Ask again
          </Button>
        )}
      </CardPresses>
    </div>
  );
}

/** The first call on a key that works: the language, who pays and what leaves, said once. */
function FirstCallCard(card: VoiceCardProps) {
  const { standing } = card;
  const own = voicePayer(standing) === "own";
  return (
    <div className="flex flex-col gap-4" data-voice-card="first">
      <CardHead title={`Talk with ${card.mateName}`}>
        {whatItDoes(card.mateName, card.chief === true)}
      </CardHead>
      <LanguageField language={card.language} onLanguage={card.onLanguage} />
      <div className="grid gap-1">
        <Text render={<p />} variant="note">
          {own
            ? "It runs on your own key: OpenAI bills you."
            : standing.admin
              ? `${standing.organization} pays. Its admins see how long each person talks, never what they say.`
              : `${standing.organization} pays. Its admins see how long you talk, never what you say.`}
        </Text>
        <VoiceLeaves mateName={card.mateName} />
      </div>
      <CardPresses>
        <Button onClick={card.onSettings} size="sm" variant="ghost">
          Voice settings
        </Button>
        <Button onClick={card.onCall} size="sm" variant="primary">
          Call {card.mateName}
        </Button>
      </CardPresses>
    </div>
  );
}

/** The key the calls run on is mended at OpenAI, or the person cannot replace it. */
function StoppedCard({ onKey, ...card }: VoiceCardProps & { readonly onKey: () => void }) {
  const { standing } = card;
  const trouble = voiceTrouble(standing);
  if (trouble === undefined) return null;
  const mend = voiceMend(trouble);
  const mends = standing.own !== null || standing.admin;
  return (
    <div className="flex flex-col gap-4" data-voice-card="stopped">
      <CardHead title={voiceTroubleWords(standing, trouble)}>
        {mends
          ? `${mend?.does ?? "Check it"} at OpenAI, then call again.`
          : `${adminsTold(standing)} You can wait, or call on your own key.`}
      </CardHead>
      <CardPresses>
        <UseShared onUseShared={card.onUseShared} standing={standing} />
        <Button onClick={onKey} size="sm" variant={mends ? "ghost" : "secondary"}>
          {mends ? "Use another key" : "Use your own key"}
        </Button>
        {mends && !checkEnds(trouble) ? (
          // Nothing but a call shows that OpenAI allows the voice model now.
          <Button onClick={card.onCall} size="sm" variant="secondary">
            Call again
          </Button>
        ) : null}
        {mends && mend !== null ? (
          <Button
            render={<a href={mend.href} rel="noreferrer" target="_blank" />}
            size="sm"
            variant="primary"
          >
            {mend.does} at OpenAI ↗
          </Button>
        ) : null}
      </CardPresses>
    </div>
  );
}

/** The card's one content for where the person stands. */
export function VoiceCard(card: VoiceCardProps) {
  const { standing, mateName } = card;
  const [keyOpen, setKeyOpen] = useState(card.ownOpen ?? false);
  const payer = voicePayer(standing);
  const trouble = voiceTrouble(standing);
  const talk = `Talk with ${mateName}`;
  const ownLead = "Only you use it, with all your Mates. Nobody else sees the key is there.";

  if (payer === null) {
    if (standing.admin)
      return (
        <KeyCard
          {...card}
          lead={whatItDoes(mateName, card.chief === true)}
          title={talk}
          who={standing.alone ? "everyone" : undefined}
        />
      );
    return keyOpen ? (
      <KeyCard {...card} lead={ownLead} title="Your own OpenAI key" who="me" />
    ) : (
      <AskCard {...card} onOwn={() => setKeyOpen(true)} />
    );
  }
  if (trouble === undefined) return <FirstCallCard {...card} />;
  const own = payer === "own";
  const refused = voiceMend(trouble) === null;
  if (keyOpen || (refused && (own || standing.admin))) {
    const replaces = own || standing.admin;
    return (
      <KeyCard
        {...card}
        foot={<UseShared onUseShared={card.onUseShared} standing={standing} />}
        lead={
          !replaces
            ? ownLead
            : own
              ? "Add another one and your calls go on."
              : `Add another one and everyone in ${standing.organization} can call again.`
        }
        title={
          !replaces
            ? "Your own OpenAI key"
            : refused
              ? voiceTroubleWords(standing, trouble)
              : own
                ? "Replace your key"
                : `Replace ${standing.organization}’s key`
        }
        who={own || !standing.admin ? "me" : "everyone"}
      />
    );
  }
  return <StoppedCard {...card} onKey={() => setKeyOpen(true)} />;
}

/**
 * A key's card under its press: a popover over the message box's phone (`side` top) or under the
 * canvas's Picture press (bottom), a bottom sheet under a finger.
 */
export function VoiceCardSurface({
  open,
  onOpenChange,
  anchor,
  label,
  side = "top",
  children,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly anchor: RefObject<HTMLElement | null>;
  readonly label: string;
  readonly side?: "top" | "bottom";
  readonly children: ReactNode;
}) {
  const touch = useMediaQuery({ pointer: "coarse" });
  const card = useRef<HTMLDivElement>(null);
  // Opened by a pointer, only a key's field takes the focus: no button looks chosen.
  const focusFirst = (openType: string) =>
    openType === "keyboard" ||
    (touch ? null : card.current?.querySelector<HTMLElement>("input[type=password], textarea")) ||
    card.current;
  const content = (
    <div className="outline-none" ref={card} tabIndex={-1}>
      {children}
    </div>
  );
  if (touch)
    return (
      <Sheet onOpenChange={onOpenChange} open={open}>
        <SheetPopup
          aria-label={label}
          data-composer-drawer-layer=""
          grab
          initialFocus={focusFirst}
          showCloseButton={false}
          side="bottom"
        >
          <SheetPanel>{content}</SheetPanel>
        </SheetPopup>
      </Sheet>
    );
  return (
    <Popover
      onOpenChange={(next, { event }) => {
        // The phone's own press closes it.
        if (!next && event.target instanceof Node && anchor.current?.contains(event.target)) return;
        onOpenChange(next);
      }}
      open={open}
    >
      <PopoverPopup
        align="end"
        anchor={anchor}
        aria-label={label}
        data-composer-drawer-layer=""
        initialFocus={focusFirst}
        side={side}
        sideOffset={8}
        steady
        width="lg"
      >
        {content}
      </PopoverPopup>
    </Popover>
  );
}

/** Over the box, in the call's own place: voice is on now, or the key broke; with its one press. */
export function VoiceLine({
  failed = false,
  children,
  press,
}: {
  readonly failed?: boolean;
  readonly children: string;
  readonly press?: ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pb-2.5"
      data-voice-line=""
      role="status"
    >
      {failed ? (
        <Failure cause={children} size="line" />
      ) : (
        <Text variant="description">{children}</Text>
      )}
      {press === undefined ? null : <span className="text-body">{press}</span>}
    </div>
  );
}
