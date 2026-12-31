/**
 * Settings › Voice and pictures and Usage › Pictures and videos for Hearth & Hull, its keys given by
 * Mira; every figure is invented.
 */
import { SettingsBarView } from "~/components/settings/SettingsBar";
import { SettingsPageContainer, SettingsRow } from "~/components/settings/settingsLayout";
import { SettingsChoice, SettingsViews } from "~/components/settings/settingsParts";
import { MadeUsage, type MadeUsageProps } from "~/components/voice/MadeUsage";
import { MediaKeys, type MediaKeysProps, ownKeyFirstWords } from "~/components/voice/MediaKeys";
import { VoicePick } from "~/components/voice/voiceFields";
import { YourVoice } from "~/components/voice/VoiceSettings";
import type { MadeUsageRow } from "~/zerops/made/madeUsage.logic";

import { ORGANIZATION_PAGES, YOUR_PAGES } from "./settings-bar.fixtures";

const ORGANIZATION = "Hearth & Hull";
const MIRA = { name: "Mira", me: true } as const;
const nothing = () => {};
const saved = () => new Promise<null>((resolve) => setTimeout(() => resolve(null), 900));

export const KEYS = {
  both: {
    openrouter: {
      giver: MIRA,
      on: "28 Dec",
      pays: ["pictures", "videos"],
      month: { spentUsd: 12.4, limitUsd: 50 },
      personUsd: 10,
    },
    openai: {
      giver: MIRA,
      on: "1 Dec",
      pays: ["calls"],
      month: { spentUsd: 18, limitUsd: 50 },
      personUsd: 10,
    },
  },
} satisfies Record<string, MediaKeysProps["keys"]>;

export interface KeysPageProps {
  readonly page: "keys" | "usage";
  readonly whose?: "organization" | "own";
  readonly keys?: MediaKeysProps["keys"];
  readonly formOpen?: MediaKeysProps["formOpen"];
  readonly managing?: MediaKeysProps["managing"];
  readonly line?: string;
  readonly member?: true;
  readonly usage?: Pick<MadeUsageProps, "initialDay" | "initialSplit">;
}

const DAYS = Array.from({ length: 30 }, (_, at) => `2026-12-${String(at + 1).padStart(2, "0")}`);

const row = (
  day: number,
  part: Partial<MadeUsageRow> & Pick<MadeUsageRow, "made" | "usd">,
): MadeUsageRow => ({
  day: DAYS[day - 1]!,
  payer: "organization",
  project: "Fernwood",
  mate: "Juno",
  person: "Ana",
  kind: "picture",
  model: "Quill 3",
  failed: 0,
  seconds: 0,
  ...part,
});

const ROWS: ReadonlyArray<MadeUsageRow> = [
  row(3, { made: 12, usd: 0.48 }),
  row(4, { made: 8, usd: 0.32, person: "Mira", mate: "Wren" }),
  row(9, { made: 21, usd: 0.84, failed: 1 }),
  row(12, { made: 2, kind: "video", model: "Reel Fast", seconds: 12, usd: 0.96 }),
  row(15, { made: 30, usd: 2.1, model: "Lumen 2", person: "Ben", project: "Atlas", mate: "Pike" }),
  row(18, { made: 14, usd: 0.56, person: null }),
  row(22, { made: 3, kind: "video", model: "Reel Fast", seconds: 22, usd: 1.76, person: "Mira" }),
  row(27, { made: 26, usd: 1.04 }),
  row(29, { made: 9, usd: 0.36, payer: "own" }),
];

/** How the person's calls sound, as their page has it over their keys. */
function YourCalls() {
  return (
    <YourVoice
      chief={
        <SettingsRow
          control={
            <VoicePick
              choices={[{ value: "vesper", label: "Vesper" }]}
              name="Your Chief Mate’s voice"
              onPick={nothing}
              value="vesper"
            />
          }
          description="Each of your Mates sets its own on its page."
          title="Your Chief Mate’s voice"
        />
      }
      language="en"
      onLanguage={nothing}
      organization={ORGANIZATION}
    />
  );
}

export function KeysPage(props: KeysPageProps) {
  const room = props.page === "keys" && props.whose === "own" ? "you" : "organization";
  const current =
    props.page === "usage" ? "/usage" : room === "you" ? "/settings/your-voice" : "/settings/voice";
  return (
    <>
      <SettingsBarView
        current={current}
        homes={{ organization: "/settings/voice", you: "/settings/your-voice" }}
        organization={ORGANIZATION}
        organizationPicture={null}
        pages={room === "you" ? YOUR_PAGES : ORGANIZATION_PAGES}
        person={{ name: props.page === "usage" && props.member ? "Ana" : "Mira", picture: null }}
        room={room}
        viewOnly={false}
      />
      <SettingsPageContainer>
        {props.page === "keys" ? (
          <>
            {props.whose === "own" ? <YourCalls /> : null}
            <MediaKeys
              keys={props.keys ?? {}}
              line={
                props.line ?? (props.whose === "own" ? ownKeyFirstWords(ORGANIZATION) : undefined)
              }
              onLimit={nothing}
              onPays={nothing}
              onRemove={nothing}
              onSave={saved}
              organization={ORGANIZATION}
              whose={props.whose ?? "organization"}
              {...(props.formOpen === undefined ? {} : { formOpen: props.formOpen })}
              {...(props.managing === undefined ? {} : { managing: props.managing })}
            />
          </>
        ) : (
          <>
            <SettingsViews
              label="Usage metric"
              onChange={nothing}
              value="made"
              views={[
                { value: "cost", label: "Cost" },
                { value: "tokens", label: "Tokens" },
                { value: "voice", label: "Voice" },
                { value: "made", label: "Pictures and videos" },
                { value: "limits", label: "Limits" },
              ]}
            >
              <SettingsChoice
                label="Usage period"
                onChange={nothing}
                options={[{ value: "month", label: "December" }]}
                value="month"
              />
            </SettingsViews>
            <MadeUsage
              {...props.usage}
              days={DAYS}
              lead={() => undefined}
              month="December"
              organization={props.member ? ORGANIZATION : undefined}
              rows={props.member ? ROWS.filter((each) => each.person === "Ana") : ROWS}
            />
          </>
        )}
      </SettingsPageContainer>
    </>
  );
}
