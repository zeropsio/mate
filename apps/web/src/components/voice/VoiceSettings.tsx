/**
 * Voice's two pages under one name: a person's own (You › Voice), whose key their calls run on and
 * the language they speak, and the organization's, for its Owners and Admins (Organization › Voice).
 */
import { ChevronRightIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";

import {
  SettingsGroup,
  SettingsPageContainer,
  SettingsRow,
} from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";
import {
  OPENAI_LIMITS_URL,
  type SpokenLanguage,
  SPOKEN_LANGUAGES,
  keyTroubleWords,
  voiceMend,
  type VoiceTrouble,
  type VoiceWords,
} from "~/zerops/voice/voice.logic";

import { useVoiceKeyDraft, type VoiceKeyDraft, VoiceKeyField, VoicePick } from "./voiceFields";
import { askForShared, VoiceLeaves } from "./VoiceSetUp";
import {
  adminNames,
  adminsTold,
  voiceAskWords,
  type VoiceStanding,
  voicePayer,
  voiceTrouble,
  type VoiceAsk,
} from "~/zerops/voice/voiceStanding";

type SaveKey = (key: string) => Promise<VoiceWords | null>;

function KeyForm({
  initial,
  onSave,
  onClose,
}: {
  readonly initial?: VoiceKeyDraft | undefined;
  readonly onSave: SaveKey;
  /** Back to the row as it stood; none where the form is all there is. */
  readonly onClose?: (() => void) | undefined;
}) {
  const draft = useVoiceKeyDraft(initial);
  return (
    <form
      className="grid max-w-md gap-3 px-2.5 pt-1 pb-2"
      onSubmit={(event) => {
        event.preventDefault();
        void draft.save(onSave).then((taken) => {
          if (taken) onClose?.();
        });
      }}
    >
      <VoiceKeyField draft={draft} label="New key" />
      <div className="flex gap-2">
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
            "Save key"
          )}
        </Button>
        {onClose === undefined ? null : (
          <Button
            disabled={draft.checking}
            onClick={onClose}
            size="sm"
            type="button"
            variant="ghost"
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** The key's trouble mended at OpenAI; nothing where only another key helps. */
function MendAtOpenAi({ trouble }: { readonly trouble: VoiceTrouble | undefined }) {
  const mend = trouble === undefined ? null : voiceMend(trouble);
  return mend === null ? null : (
    <Button
      render={<a href={mend.href} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="ghost"
    >
      {mend.does} at OpenAI ↗
    </Button>
  );
}

const refuses = (trouble: VoiceTrouble | undefined): boolean =>
  trouble !== undefined && voiceMend(trouble) === null;

/** What is wrong with a key, in its row's line. */
const keyTrouble = (whose: string, trouble: VoiceTrouble, then: string) => (
  <Failure
    cause={`${refuses(trouble) ? `OpenAI no longer accepts ${whose}.` : keyTroubleWords(whose, trouble)} ${then}`}
    size="line"
  />
);

export interface YourVoiceProps {
  readonly standing: VoiceStanding;
  readonly ask: VoiceAsk | null;
  readonly language: SpokenLanguage;
  readonly onLanguage: (language: SpokenLanguage) => void;
  readonly onSave: SaveKey;
  readonly onRemove: () => void;
  readonly onAsk: () => void;
  readonly onTakeBack: () => void;
  /** The person's other organizations with a key of their own. */
  readonly elsewhere?: string | undefined;
  /** Several organizations: a key works in one. */
  readonly several?: boolean | undefined;
  readonly formOpen?: boolean | undefined;
  /** The organization's own Voice page, for an admin. */
  readonly organizationPage?: ReactElement | undefined;
  /** How the person's Chief Mate sounds, whose own page has no settings. */
  readonly chief?: ReactNode;
}

/** You › Voice. */
export function YourVoice({
  standing,
  ask,
  language,
  onLanguage,
  onSave,
  onRemove,
  onAsk,
  onTakeBack,
  elsewhere,
  several = false,
  formOpen = false,
  organizationPage,
  chief,
}: YourVoiceProps) {
  const [open, setOpen] = useState(formOpen);
  const { organization, admin, shared, own } = standing;
  const payer = voicePayer(standing);
  const trouble = voiceTrouble(standing);
  const names = adminNames(standing);

  const line = (): ReactNode => {
    if (own !== null) {
      if (own.trouble !== undefined)
        return keyTrouble("your key", own.trouble, "Your calls wait for you.");
      const from = own.movedFrom === undefined ? "" : `, moved here from ${own.movedFrom}`;
      return `Your own key${from}. OpenAI bills you${shared === null ? "" : `, not ${organization}`}.`;
    }
    if (shared !== null) {
      if (shared.trouble !== undefined)
        return keyTrouble(
          `${organization}’s key`,
          shared.trouble,
          admin ? "Nobody can call on it." : adminsTold(standing),
        );
      return `From ${organization}, which pays for your calls.`;
    }
    if (admin) return "Not set up. You can turn voice on for everyone, or only for you.";
    if (ask?.state === "asked") return `Not set up. You asked ${names} ${ask.at}.`;
    if (ask?.state === "not-now") return `Not set up. ${ask.by} said not now on ${ask.on}.`;
    return `Not set up. ${names} can turn it on for everyone in ${organization}.`;
  };

  const add = (label: string) => (
    <Button onClick={() => setOpen(true)} size="sm" variant="ghost">
      {label}
    </Button>
  );
  const remove = () =>
    void (
      shared === null
        ? askConfirm({
            title: "Remove your key?",
            description: "You can’t call your Mates until you add another one.",
            confirm: "Remove",
            tone: "destructive",
          })
        : askForShared(organization)
    ).then((yes) => {
      if (yes) onRemove();
    });

  const control = open ? undefined : (
    <span className="flex flex-wrap justify-end gap-1">
      {payer === "own" ? (
        <>
          {add("Replace")}
          <Button onClick={remove} size="sm" variant="ghost">
            {shared === null ? "Remove" : `Use ${organization}’s`}
          </Button>
          <MendAtOpenAi trouble={trouble} />
        </>
      ) : payer === "shared" ? (
        <>
          {trouble !== undefined && admin && organizationPage !== undefined ? (
            <Button render={organizationPage} size="sm" variant="secondary">
              {refuses(trouble) ? "Replace it" : "Open its page"}
            </Button>
          ) : null}
          {add("Use your own")}
        </>
      ) : (
        <>
          {admin ? (
            organizationPage === undefined ? null : (
              <Button render={organizationPage} size="sm" variant="secondary">
                Set up for {organization}
              </Button>
            )
          ) : ask === null ? (
            <Button onClick={onAsk} size="sm" variant="secondary">
              Ask {names}
            </Button>
          ) : ask.state === "asked" ? (
            <Button onClick={onTakeBack} size="sm" variant="ghost">
              Take back
            </Button>
          ) : (
            <Button onClick={onAsk} size="sm" variant="ghost">
              Ask again
            </Button>
          )}
          {add("Add your own key")}
        </>
      )}
    </span>
  );

  return (
    <SettingsPageContainer>
      <SettingsGroup
        line={
          several
            ? `A key works in one organization: this one is for your Mates in ${organization}.`
            : undefined
        }
        title={`Your calls in ${organization}`}
      >
        <SettingsRow
          control={control}
          description={
            <>
              {line()}
              {elsewhere === undefined ? null : ` Your key in ${elsewhere} works only there.`}
            </>
          }
          title="OpenAI key"
        >
          {open ? <KeyForm onClose={() => setOpen(false)} onSave={onSave} /> : null}
        </SettingsRow>
        <SettingsRow
          control={
            <VoicePick
              choices={SPOKEN_LANGUAGES}
              name="Language you speak"
              onPick={onLanguage}
              value={language}
            />
          }
          description={
            several ? `Your Mates in ${organization} speak it too.` : "Your Mates speak it too."
          }
          title="Language you speak"
        />
        {chief}
      </SettingsGroup>
      {admin && organizationPage !== undefined && payer !== null ? (
        <SettingsGroup title={`Everyone in ${organization}`}>
          <Row
            line={
              shared === null
                ? "Not set up. Others can’t call their Mates yet."
                : `On, with the key ${shared.by} set.`
            }
            meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
            pressable
            render={organizationPage}
            size="sm"
            title={`Voice for everyone in ${organization}`}
          />
        </SettingsGroup>
      ) : null}
      <div className="px-3">
        <VoiceLeaves />
      </div>
    </SettingsPageContainer>
  );
}

export interface OrganizationVoiceProps {
  readonly standing: VoiceStanding;
  /** Who asked for it, by name. */
  readonly waiting: ReadonlyArray<string>;
  /** This month's calls on the key, in one line. */
  readonly month: string;
  readonly onSave: SaveKey;
  readonly onRemove: () => void;
  readonly usagePage: ReactElement;
  readonly formOpen?: boolean | undefined;
}

/** Organization › Voice. */
export function OrganizationVoice({
  standing,
  waiting,
  month,
  onSave,
  onRemove,
  usagePage,
  formOpen = false,
}: OrganizationVoiceProps) {
  const [open, setOpen] = useState(formOpen);
  const { organization, shared } = standing;
  const remove = () =>
    void askConfirm({
      title: `Turn voice off in ${organization}?`,
      description:
        "Nobody can call on this key any more. Whoever has a key of their own still can.",
      confirm: "Remove key",
      tone: "destructive",
    }).then((yes) => {
      if (yes) onRemove();
    });
  return (
    <SettingsPageContainer>
      <SettingsGroup
        line="Everyone can call their own Mates, now and later, on one OpenAI key."
        title={`Voice for everyone in ${organization}`}
      >
        <SettingsRow
          control={
            shared === null || open ? undefined : (
              <span className="flex flex-wrap justify-end gap-1">
                <MendAtOpenAi trouble={shared.trouble} />
                <Button
                  onClick={() => setOpen(true)}
                  size="sm"
                  variant={refuses(shared.trouble) ? "secondary" : "ghost"}
                >
                  Replace
                </Button>
                <Button onClick={remove} size="sm" variant="ghost">
                  Remove
                </Button>
              </span>
            )
          }
          description={
            shared === null
              ? waiting.length === 0
                ? "Not set up. Nobody here can call on it yet."
                : `Not set up. ${voiceAskWords(waiting)}`
              : shared.trouble === undefined
                ? `Set by ${shared.by}, ${shared.on}. ${organization} pays OpenAI.`
                : keyTrouble("the key", shared.trouble, "Nobody can call on it.")
          }
          title="OpenAI key"
        >
          {shared === null || open ? (
            <KeyForm onClose={shared === null ? undefined : () => setOpen(false)} onSave={onSave} />
          ) : null}
        </SettingsRow>
        {shared === null ? null : (
          <>
            <SettingsRow
              control={
                <Button render={usagePage} size="sm" variant="ghost">
                  Open Usage
                </Button>
              }
              description={month}
              title="This month"
            />
            <SettingsRow
              control={
                <Button
                  render={<a href={OPENAI_LIMITS_URL} rel="noreferrer" target="_blank" />}
                  size="sm"
                  variant="ghost"
                >
                  Set it at OpenAI ↗
                </Button>
              }
              description="OpenAI holds it, on the key’s project. Calls stop when it is reached."
              title="Monthly limit"
            />
          </>
        )}
      </SettingsGroup>
      <div className="grid gap-1 px-3">
        <Text render={<p />} variant="note">
          Admins see how long each person talks and what it costs, never what they say. Somebody
          with a key of their own calls on that one, and pays for it.
        </Text>
        <VoiceLeaves />
      </div>
    </SettingsPageContainer>
  );
}
