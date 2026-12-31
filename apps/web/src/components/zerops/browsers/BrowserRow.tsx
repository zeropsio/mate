import { agoWords } from "@t3tools/shared/timeWords";
import { useState } from "react";
import { SettingsRow } from "~/components/settings/settingsLayout";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { BrowserActions } from "./BrowserActions";
import { ConfirmBrowserDialog, OwnCodeDialog } from "./BrowserDialogs";
import { askSignOut, browserTitle, type browserRows, type Reader } from "./browserDisplay";

type Row = ReturnType<typeof browserRows>[number];
type Question = NonNullable<Row["question"]>;

export function BrowserRow({
  row,
  reader,
  now,
  windowOnly,
}: {
  readonly row: Row;
  readonly reader: Reader;
  readonly now: number;
  readonly windowOnly: boolean;
}) {
  const ago = (at: string) => agoWords(at, now, { style: "sentence" });
  const first = ago(row.firstUsedAt);
  const last = row.signedOutAt
    ? "signed out " + ago(row.signedOutAt)
    : row.own
      ? null
      : "last used " + ago(row.lastUsedAt);
  const { end } = reader;
  const name = browserTitle(row.name);
  // What the open dialog is about stays in it while it closes, though HQ's list no longer asks.
  const [asked, setAsked] = useState<{ question: Question; open: boolean }>();
  const [shown, setShown] = useState<{ code: string; open: boolean }>();
  const { question, code } = row;
  return (
    <SettingsRow
      titleWraps
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 wrap-anywhere">{name}</span>
          {row.own ? <Badge>this one</Badge> : null}
          {row.known ? null : <Badge>Not confirmed</Badge>}
        </span>
      }
      description={
        <>
          First used {first}
          {last ? <>, {last}</> : null}
        </>
      }
      control={
        <span className="flex flex-wrap items-start justify-end gap-2">
          {question ? (
            <Button
              aria-label={`Confirm ${name}`}
              size="sm"
              variant="ghost"
              onClick={() => setAsked({ question, open: true })}
            >
              Confirm
            </Button>
          ) : code ? (
            <Button size="sm" variant="ghost" onClick={() => setShown({ code, open: true })}>
              Show code
            </Button>
          ) : null}
          {row.signsOut && end ? (
            <BrowserActions
              name={name}
              press={reader.presses.get(row.id)}
              end={() => void askSignOut(row, end)}
            />
          ) : null}
        </span>
      }
    >
      {asked ? (
        <ConfirmBrowserDialog
          question={question ?? asked.question}
          reader={reader}
          open={asked.open && question !== undefined}
          close={() => setAsked({ ...asked, open: false })}
        />
      ) : null}
      {shown ? (
        <OwnCodeDialog
          code={code ?? shown.code}
          windowOnly={windowOnly}
          open={shown.open && code !== undefined}
          close={() => setShown({ ...shown, open: false })}
        />
      ) : null}
    </SettingsRow>
  );
}
