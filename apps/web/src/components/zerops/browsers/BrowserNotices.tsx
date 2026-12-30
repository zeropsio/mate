import type { BrowserPress } from "@t3tools/client-runtime/data";
import { zeropsGuiBase } from "@t3tools/client-runtime/zerops/gui";
import { useEffect, useRef } from "react";
import { BrowserCode } from "~/components/ui/browser-code";
import { noticeDoor } from "~/lib/notices";
import type { useNewBrowsers } from "~/zerops/browsers";
import { Button } from "~/components/ui/button";
import { SpinnerOver } from "~/components/ui/spinner";
import {
  browserName,
  missingEnds,
  browserNotices,
  browserOutcome,
  ownWords,
} from "./browserDisplay";
import { QuestionToast } from "./QuestionToast";

export function BrowserNotices({
  reader,
  inSettings,
  closed,
  close,
  windowOnly,
  signOut,
  thisBrowser,
}: {
  readonly reader: ReturnType<typeof useNewBrowsers>;
  readonly inSettings: boolean;
  readonly closed: string | null;
  readonly close: (id: string) => void;
  readonly windowOnly: boolean;
  readonly signOut: () => Promise<void>;
  readonly thisBrowser: (() => { id: string } | null) | undefined;
}) {
  const { questions, own } = browserNotices(reader, inSettings, closed);
  const ownId = own?.id;
  const code = own?.code;
  useEffect(() => {
    if (!ownId || !code) return;
    let active = true;
    const id = noticeDoor.add({
      ...noticeDoor.stacked({
        type: "info",
        timeout: 0,
        title: "This browser is new to your account",
        description: (
          <span className="grid gap-2">
            <BrowserCode code={code} />
            {ownWords(windowOnly)}
          </span>
        ),
      }),
      onClose: () => {
        if (active) close(ownId);
      },
    });
    return () => {
      active = false;
      noticeDoor.close(id);
    };
  }, [ownId, code, close, windowOnly]);

  const handed = useRef(new WeakSet());
  const { presses, said } = reader;
  useEffect(() => {
    for (const [id, press] of presses) {
      if (handed.current.has(press)) continue;
      const result = browserOutcome(press, press.state === "ended" && id === thisBrowser?.()?.id);
      if (!result) continue;
      handed.current.add(press);
      if (result === "signOut") void signOut();
      else
        noticeDoor.add(
          noticeDoor.stacked({
            ...result,
            ...(press.state === "ended"
              ? {
                  actionProps: {
                    children: "Change password",
                    onClick: () =>
                      window.open(
                        zeropsGuiBase() + "/settings/security",
                        "_blank",
                        "noopener,noreferrer",
                      ),
                  },
                }
              : {}),
          }),
        );
      said?.(id);
    }
  }, [presses, said, signOut, thisBrowser]);
  return (
    <>
      {questions.map((question) => (
        <QuestionToast key={question.id} question={question} reader={reader} />
      ))}
      {missingEnds(reader).map(([id, press]) => (
        <MissingEnd key={id} id={id} press={press} end={reader.end} />
      ))}
    </>
  );
}

function MissingEnd({
  id,
  press,
  end,
}: {
  id: string;
  press: BrowserPress;
  end: ReturnType<typeof useNewBrowsers>["end"];
}) {
  useEffect(() => {
    const name = browserName(press.name);
    const toast = noticeDoor.add(
      noticeDoor.stacked({
        type: "warning",
        timeout: 0,
        data: { standing: true },
        title: `We can't tell yet if ${name} is signed out`,
        description: (
          <Button
            className="justify-self-end"
            size="sm"
            variant="secondary"
            disabled={press.state === "ending"}
            onClick={() => void end?.(id)}
          >
            <SpinnerOver waitsFor={press.state === "ending" ? "Signing out" : undefined}>
              Try again
            </SpinnerOver>
          </Button>
        ),
      }),
    );
    return () => {
      noticeDoor.close(toast);
    };
  }, [id, press, end]);
  return null;
}
