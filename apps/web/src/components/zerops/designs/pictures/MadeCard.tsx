/**
 * The card under the Picture press that makes a picture or a video on a key: the words, the few
 * choices the act has, and at its foot whose key pays, what is left this month and the press with
 * its price. Where no key pays it asks for one in the same card, as voice asks for its key
 * (`VoiceSetUp`): a member asks the Owners or brings their own, an Owner gives the organisation's.
 * Its press hands the make to the Mate (`designs.make`); the box shows it from then on.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { useEffect, useId, useState, type ReactNode } from "react";

import {
  organizationVoiceLink as organizationKeysLink,
  yourVoiceLink as yourKeysLink,
} from "~/components/voice/voicePlaces";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Label } from "~/components/ui/label";
import { Meter } from "~/components/ui/meter";
import { PictureFrame } from "~/components/ui/picture-frame";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Spinner, SpinnerOver } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import {
  adminNamesOf,
  videoPriceOf,
  keyMakerOf,
  type MakeRefused,
  madeStep,
  madeTitle,
  madeTroubleWords,
  missingWords,
  PROVIDER_NAMES,
  PROVIDER_PAGES,
  troubleAgain,
  wordsAsked,
  wordsOptional,
  type VideoModel,
  type CardAct,
  type CardOffer,
  type PictureModel,
  type CardKind,
  type KeyProvider,
} from "~/zerops/made/madeStanding";
import { usdWords } from "@t3tools/shared/usageFormat";
import type { VoiceWords } from "~/zerops/voice/voice.logic";

import {
  useVoiceKeyDraft,
  type VoiceKeyDraft,
  VoiceKeyField,
  VoicePick,
} from "../../../voice/voiceFields";
import { ratioValue, widerShapes } from "./pictures.logic";

/** What a press of Make hands the Mate. */
export interface MakeRequest {
  readonly kind: CardKind;
  readonly act: CardAct;
  readonly model: string;
  readonly words: string;
  readonly ratio: string;
  readonly seconds?: number;
  /** A video's price as the card showed it: HQ refuses another. */
  readonly price?: number;
}

export interface MadePresses {
  /** Hands the make over; null once the Mate took it, else why not, in words. */
  readonly make: (ask: MakeRequest) => Promise<MakeRefused | null>;
  /** Tries the key and keeps it; null once kept. */
  readonly saveKey: (
    provider: KeyProvider,
    key: string,
    who: "everyone" | "me",
  ) => Promise<VoiceWords | null>;
  readonly ask: () => void;
  readonly takeBack: () => void;
  /** The giver lets the organisation's key pay for this kind too. */
  readonly letIt: () => void;
  /** Asks HQ to check the key again, which costs nothing. */
  readonly check: () => void;
}

/** A card as a design state shows it: typed, sent, refused, its key form open. */
export interface MadeDraft {
  readonly words?: string;
  readonly seconds?: number;
  readonly sending?: boolean;
  readonly refused?: string;
  readonly keyOpen?: boolean;
  readonly key?: VoiceKeyDraft;
  readonly provider?: KeyProvider;
}

export interface MadeCardProps {
  readonly kind: CardKind;
  readonly act: CardAct;
  /** HQ's offer to the person; null while it is read, the press turning until it is. */
  readonly offer: CardOffer | null;
  /** The picture it starts from, as the page loads it; none for a new one. */
  readonly from?: string | null | undefined;
  /** The box's own shape: what a new picture is made at, `5:6`. */
  readonly ratio: string;
  /** The box's width over its height, exactly: what a wider picture is wider than. */
  readonly boxRatio?: number | undefined;
  readonly presses: MadePresses;
  readonly draft?: MadeDraft | undefined;
}

/** A make's model: the first HQ offers that takes the act. */
const modelsFor = (offer: CardOffer, kind: CardKind, act: CardAct) =>
  kind === "video"
    ? (offer.videos?.models ?? [])
    : (offer.pictures?.models ?? []).filter((model) => model.acts.includes(act));

/** What stands while the offer is read: the make's own shape, its press turning. */
const READING: CardOffer = {
  organization: "",
  admins: [],
  admin: false,
  payer: "organization",
  pictures: { models: [] },
  videos: { models: [] },
};

export function MadeCard({
  kind,
  act,
  offer: read,
  from,
  ratio,
  boxRatio,
  presses,
  draft,
}: MadeCardProps) {
  const reading = read === null;
  const offer = read ?? READING;
  const [keyOpen, setKeyOpen] = useState(draft?.keyOpen ?? false);
  const [words, setWords] = useState(draft?.words ?? "");
  const models = modelsFor(offer, kind, act);
  const [modelId, setModelId] = useState(models[0]?.id ?? null);
  const model = models.find((each) => each.id === modelId) ?? models[0] ?? null;
  const video = kind === "video" ? (model as VideoModel | null) : null;
  const picture = kind === "picture" ? (model as PictureModel | null) : null;
  const [seconds, setSeconds] = useState(draft?.seconds ?? video?.seconds[1] ?? 6);
  // Wider is wider than the box: the shapes the model makes past the box's own, the narrowest first.
  const wider = widerShapes(picture?.ratios ?? [], boxRatio ?? ratioValue(ratio));
  const [chosenWide, setWide] = useState<string | null>(null);
  const wide = chosenWide !== null && wider.includes(chosenWide) ? chosenWide : (wider[0] ?? null);
  // A wider picture with no wider shape is not made: it would be paid for and change nothing.
  const noWider = act === "wider" && picture !== null && wide === null;
  const [sending, setSending] = useState(draft?.sending ?? false);
  const [refused, setRefused] = useState<string | null>(draft?.refused ?? null);
  // Not known whether HQ took it: no second press while the card stands, the box will show it.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const step = madeStep(offer, kind, keyOpen);
  const asked = wordsAsked(kind, act);
  const wordsId = useId();
  const price = video === null ? null : videoPriceOf(video, seconds);
  const ready =
    step.step === "make" &&
    model !== null &&
    offer.trouble === undefined &&
    !sending &&
    !unconfirmed &&
    !noWider &&
    (wordsOptional(act) || words.trim().length > 0);

  // "Save and make": once the key is kept and HQ's offer says it pays, the make goes as pressed.
  const [makeOnce, setMakeOnce] = useState(false);
  useEffect(() => {
    if (makeOnce && ready) {
      setMakeOnce(false);
      make();
    }
  });
  const make = () => {
    if (!ready || model === null) return;
    setSending(true);
    setRefused(null);
    void presses
      .make({
        kind,
        act,
        model: model.id,
        words: words.trim(),
        ratio: act === "wider" ? (wide ?? ratio) : ratio,
        ...(video === null ? {} : { seconds, price: price ?? 0 }),
      })
      .then((failure) => {
        setSending(false);
        setRefused(failure?.words ?? null);
        setUnconfirmed(failure?.unconfirmed === true);
      });
  };

  return (
    <form
      className="flex flex-col gap-4"
      data-made-card={step.step}
      onSubmit={(event) => {
        event.preventDefault();
        make();
      }}
    >
      <Text render={<h2 />} variant="heading">
        {madeTitle(kind, act)}
      </Text>
      {from === undefined || from === null ? null : (
        <div className="flex gap-3">
          <PictureFrame className="size-16 shrink-0" size="control">
            <img alt="" className="size-full object-cover" src={from} />
          </PictureFrame>
          {asked === null ? null : (
            <WordsField
              id={wordsId}
              onChange={setWords}
              optional={wordsOptional(act)}
              placeholder={asked}
              value={words}
            />
          )}
        </div>
      )}
      {(from === undefined || from === null) && asked !== null ? (
        <WordsField
          id={wordsId}
          onChange={setWords}
          optional={wordsOptional(act)}
          placeholder={asked}
          value={words}
        />
      ) : null}
      {video === null ? null : (
        <div className="flex items-center justify-between gap-3">
          <ToggleGroup
            aria-label="Seconds"
            onValueChange={([value]) => {
              const next = Number(value);
              if (video.seconds.includes(next)) setSeconds(next);
            }}
            value={[String(seconds)]}
          >
            {video.seconds.map((each) => (
              <Toggle key={each} value={String(each)}>
                {`${each} s`}
              </Toggle>
            ))}
          </ToggleGroup>
          <Text variant="meta">
            {[video.resolution, video.sound === true ? null : "silent"].filter(Boolean).join(", ")}
          </Text>
        </div>
      )}
      {noWider ? (
        <Text variant="note">It is already as wide as this model makes pictures.</Text>
      ) : act === "wider" && picture !== null && wide !== null ? (
        <ToggleGroup
          aria-label="Shape"
          onValueChange={([value]) => {
            if (value !== undefined && wider.includes(value)) setWide(value);
          }}
          value={[wide]}
        >
          {wider.map((each) => (
            <Toggle key={each} value={each}>
              {each}
            </Toggle>
          ))}
        </ToggleGroup>
      ) : null}
      {step.step === "key" ? (
        <KeyStep
          draft={draft}
          videos={step.videos}
          onBack={keyOpen ? () => setKeyOpen(false) : undefined}
          onSaved={() => {
            setKeyOpen(false);
            setMakeOnce(true);
          }}
          organization={offer.organization}
          presses={presses}
          who={step.who}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {/* One line's height whatever it says, so the card never grows under the press. */}
          <div className="flex min-h-6 items-center">
            <FootLine
              kind={kind}
              offer={offer}
              refused={refused}
              step={step.step === "not-on" ? "not-on" : step.step}
            />
          </div>
          <div className="flex min-h-7 items-center justify-between gap-3">
            {step.step !== "make" || offer.trouble !== undefined || model === null ? (
              <span />
            ) : models.length > 1 ? (
              <VoicePick
                choices={models.map((each) => ({ value: each.id, label: each.name }))}
                name="Model"
                onPick={setModelId}
                value={model.id}
              />
            ) : (
              <Text variant="meta">{model.name}</Text>
            )}
            {/* One row: a trouble's own presses stand in Make it's place, since nothing makes then. */}
            <div className="flex items-center justify-end gap-2">
              <FootPresses
                kind={kind}
                offer={offer}
                onKey={() => setKeyOpen(true)}
                presses={presses}
                step={step}
              />
              {step.step === "make" && offer.trouble === undefined && !noWider ? (
                <>
                  {picture === null ? null : (
                    <Text variant="meta">{`about ${usdWords(picture.aboutUsd)}`}</Text>
                  )}
                  <Button disabled={!ready} size="sm" type="submit" variant="primary">
                    {/* The Mate takes it in a moment: the press keeps its size meanwhile. */}
                    <SpinnerOver
                      waitsFor={
                        sending
                          ? "Handing it to the Mate"
                          : reading
                            ? "Reading what it costs"
                            : undefined
                      }
                    >
                      {price === null ? "Make it" : `Make it · ${usdWords(price)}`}
                    </SpinnerOver>
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

function WordsField({
  id,
  placeholder,
  value,
  onChange,
  optional,
}: {
  readonly id: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly optional: boolean;
}) {
  return (
    <Textarea
      aria-label={placeholder}
      autoFocus
      className="min-w-0 flex-1"
      id={id}
      maxLength={4000}
      onChange={(event) => onChange(event.target.value)}
      placeholder={optional ? `${placeholder} (or leave it)` : placeholder}
      size="sm"
      value={value}
    />
  );
}

/** What stands at the foot's start: whose key and what is left, its trouble, or why none pays. */
function FootLine({
  offer,
  kind,
  step,
  refused,
}: {
  readonly offer: CardOffer;
  readonly kind: CardKind;
  readonly step: "make" | "ask" | "not-on";
  readonly refused: string | null;
}) {
  if (refused !== null) return <Failure cause={refused} size="line" />;
  if (step !== "make")
    return (
      <Text className="min-w-0 flex-1" variant="note">
        {missingWords(offer, kind)}
      </Text>
    );
  const trouble = offer.trouble;
  if (trouble !== undefined) {
    const again = troubleAgain(trouble);
    const told =
      offer.admin || offer.payer === "own" || trouble.reason === "over-limit"
        ? null
        : `${adminNamesOf(offer)} ${oneOrMany(offer.admins.length, "has", "have")} been told.`;
    return (
      <Failure
        cause={[madeTroubleWords(offer, trouble), again ?? told].filter(Boolean).join(" ")}
        size="line"
      />
    );
  }
  const left = offer.left;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {left === undefined ? null : (
        <Meter
          className="w-10 shrink-0"
          tone={left.usd / left.of < 0.2 ? "warning" : "neutral"}
          value={left.usd / left.of}
        />
      )}
      <Text truncate variant="note">
        {left === undefined
          ? `On ${offer.payer === "own" ? "your key" : `${offer.organization}’s key`}`
          : `${usdWords(left.usd)} left on ${offer.payer === "own" ? "your key" : `${offer.organization}’s key`}`}
      </Text>
    </span>
  );
}

/** The presses that mend what the foot says: ask, bring a key, let it, check, raise. */
function FootPresses({
  offer,
  kind,
  step,
  presses,
  onKey,
}: {
  readonly offer: CardOffer;
  readonly kind: CardKind;
  readonly step: ReturnType<typeof madeStep>;
  readonly presses: MadePresses;
  readonly onKey: () => void;
}): ReactNode {
  const names = adminNamesOf(offer);
  const own = (
    <Button onClick={onKey} size="sm" type="button" variant="ghost">
      Use your own key
    </Button>
  );
  if (step.step === "ask") {
    const ask = offer.ask ?? null;
    const here = offer.missing?.reason === "not-here";
    return (
      <>
        {here ? null : own}
        {ask?.state === "asked" ? (
          <Button onClick={presses.takeBack} size="sm" type="button" variant="ghost">
            Take back
          </Button>
        ) : (
          <Button onClick={presses.ask} size="sm" type="button" variant="primary">
            {ask === null ? `Ask ${names}` : "Ask again"}
          </Button>
        )}
      </>
    );
  }
  if (step.step === "not-on") {
    if (step.giver.me && !step.never)
      return (
        <Button onClick={presses.letIt} size="sm" type="button" variant="primary">
          {kind === "video" ? "Let it make videos" : "Let it make pictures"}
        </Button>
      );
    return offer.admin ? (
      <Button onClick={onKey} size="sm" type="button" variant="secondary">
        {step.never
          ? "Add an OpenRouter key"
          : `Add a key for ${kind === "video" ? "videos" : "pictures"}`}
      </Button>
    ) : (
      <>
        {own}
        <Button onClick={presses.ask} size="sm" type="button" variant="primary">
          {`Ask ${names}`}
        </Button>
      </>
    );
  }
  if (step.step !== "make" || offer.trouble === undefined) return null;
  const trouble = offer.trouble;
  const mends = offer.admin || offer.payer === "own";
  if (trouble.reason === "over-limit")
    return mends ? (
      <Button
        render={offer.payer === "own" ? yourKeysLink : organizationKeysLink}
        size="sm"
        variant="secondary"
      >
        Raise it
      </Button>
    ) : (
      own
    );
  if (!mends) return own;
  const provider = offer.provider ?? "openrouter";
  if (trouble.reason === "key-refused")
    return (
      <Button onClick={onKey} size="sm" type="button" variant="secondary">
        Replace it
      </Button>
    );
  return (
    <>
      <Button onClick={presses.check} size="sm" type="button" variant="ghost">
        Try again
      </Button>
      <Button
        render={<a href={PROVIDER_PAGES[provider].credit} rel="noreferrer" target="_blank" />}
        size="sm"
        variant="secondary"
      >
        Add credit ↗
      </Button>
    </>
  );
}

/** A key given in the card: which provider, the key, whose it is; saved, and the make goes on. */
function KeyStep({
  who: fixed,
  videos,
  organization,
  presses,
  draft,
  onSaved,
  onBack,
}: {
  /** Back to the card as it stood, where the key was asked for by a press. */
  readonly onBack?: (() => void) | undefined;
  readonly who: "everyone" | "me" | "choose";
  readonly videos: boolean;
  readonly organization: string;
  readonly presses: MadePresses;
  readonly draft?: MadeDraft | undefined;
  readonly onSaved: () => void;
}) {
  const key = useVoiceKeyDraft(draft?.key);
  const [provider, setProvider] = useState<KeyProvider>(
    videos ? "openrouter" : (draft?.provider ?? "openrouter"),
  );
  const [chosen, setChosen] = useState<"everyone" | "me">("everyone");
  const who = fixed === "choose" ? chosen : fixed;
  const whoId = useId();
  const save = () =>
    void key
      .save((typed) => presses.saveKey(provider, typed, who))
      .then((taken) => {
        if (taken) onSaved();
      });
  return (
    <div className="flex flex-col gap-4">
      {videos ? null : (
        <ToggleGroup
          aria-label="Provider"
          disabled={key.checking}
          onValueChange={([value]) => {
            if (value === "openrouter" || value === "openai") setProvider(value);
          }}
          value={[provider]}
        >
          <Toggle value="openrouter">OpenRouter</Toggle>
          <Toggle value="openai">OpenAI</Toggle>
        </ToggleGroup>
      )}
      <VoiceKeyField
        draft={key}
        {...(who === "me" ? { label: `Your own ${PROVIDER_NAMES[provider]} key` } : {})}
        maker={keyMakerOf(provider)}
      />
      {fixed !== "choose" ? null : (
        <div className="grid gap-1">
          <Label id={whoId}>Who uses it</Label>
          <RadioGroup
            aria-labelledby={whoId}
            className="-mx-2"
            disabled={key.checking}
            layout="list"
            onValueChange={(value) => setChosen(value === "me" ? "me" : "everyone")}
            value={chosen}
          >
            <RadioRow size="xs" title={`Everyone in ${organization}`} value="everyone" />
            <RadioRow size="xs" title="Only you" value="me" />
          </RadioGroup>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <Text variant="note">
          {provider === "openai" ? "Pictures only: OpenAI makes no videos." : null}
        </Text>
        <span className="flex gap-2">
          {onBack === undefined ? null : (
            <Button
              disabled={key.checking}
              onClick={onBack}
              size="sm"
              type="button"
              variant="ghost"
            >
              Back
            </Button>
          )}
          <Button
            disabled={key.checking || key.typed.trim().length === 0}
            onClick={save}
            size="sm"
            type="button"
            variant="primary"
          >
            {key.checking ? <Spinner className="size-3.5" /> : null}
            {key.checking ? "Checking…" : "Save and make"}
          </Button>
        </span>
      </div>
    </div>
  );
}
