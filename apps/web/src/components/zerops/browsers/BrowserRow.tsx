import { agoWords } from "@t3tools/shared/timeWords";
import { SettingsRow } from "~/components/settings/settingsLayout";
import { Badge } from "~/components/ui/badge";
import { BrowserCode } from "~/components/ui/browser-code";
import { BrowserActions } from "./BrowserActions";
import {
  askSignOut,
  browserTitle,
  COMPARE_WORDS,
  comparePresses,
  ownWords,
  type browserRows,
  type Reader,
} from "./browserDisplay";

export function BrowserRow({
  row,
  reader,
  now,
  windowOnly,
}: {
  readonly row: ReturnType<typeof browserRows>[number];
  readonly reader: Reader;
  readonly now: number;
  readonly windowOnly: boolean;
}) {
  const ago = (at: string) => agoWords(at, now, { style: "sentence" });
  const first = ago(row.firstUsedAt);
  const last = ago(row.lastUsedAt);
  const { end } = reader;
  const name = browserTitle(row.name);
  const press = reader.presses.get(row.id);
  return (
    <SettingsRow
      titleWraps
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 wrap-anywhere">{name}</span>
          {row.own ? <Badge>this one</Badge> : null}
          {!row.known ? <Badge tone="warning">New</Badge> : null}
        </span>
      }
      description={
        <>
          {row.own || last !== first ? <>First used {first}</> : null}
          {row.own ? null : last === first ? <>Last used {last}</> : <>, last used {last}</>}
        </>
      }
      status={
        row.action === "compare"
          ? COMPARE_WORDS
          : row.known
            ? null
            : reader.claims === "unread"
              ? "Reload Mate here to confirm it"
              : row.own && row.code
                ? ownWords(windowOnly)
                : null
      }
      control={
        row.action === "signOut" && end ? (
          <BrowserActions name={name} press={press} end={() => void askSignOut(row, end)} />
        ) : null
      }
    >
      {row.code && (row.action === "compare" || (row.own && reader.claims === "new")) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2">
          <BrowserCode code={row.code} />
          {row.question ? (
            <BrowserActions name={name} press={press} {...comparePresses(row.question, reader)} />
          ) : null}
        </div>
      ) : null}
    </SettingsRow>
  );
}
