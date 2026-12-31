import type { BrowserPress } from "@t3tools/client-runtime/data";
import { useEffect, useRef } from "react";
import { noticeDoor } from "~/lib/notices";
import type { useBrowserOutcomes } from "~/zerops/browsers";
import { SpinnerOver } from "~/components/ui/spinner";
import { browserOutcome, browserTitle, missingEnds, passwordPage } from "./browserDisplay";

/** What the person's own press in Settings › Browsers did. No browser is told of here by itself. */
export function BrowserNotices({
  reader,
  inSettings,
  signOut,
}: {
  readonly reader: ReturnType<typeof useBrowserOutcomes>;
  readonly inSettings: boolean;
  readonly signOut: () => Promise<void>;
}) {
  const handed = useRef(new WeakSet());
  const { presses, said } = reader;
  useEffect(() => {
    for (const [id, press] of presses) {
      if (handed.current.has(press)) continue;
      const result = browserOutcome(press);
      if (!result) continue;
      handed.current.add(press);
      if (result === "signOut") void signOut();
      else
        noticeDoor.add(
          noticeDoor.stacked({
            ...result,
            ...(press.state === "ended" && press.notMe
              ? {
                  actionProps: {
                    children: "Change password",
                    onClick: () => window.open(passwordPage(), "_blank", "noopener,noreferrer"),
                  },
                }
              : {}),
          }),
        );
      said?.(id);
    }
  }, [presses, said, signOut]);
  return (
    <>
      {missingEnds(reader, inSettings).map(([id, press]) => (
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
  end: ReturnType<typeof useBrowserOutcomes>["end"];
}) {
  useEffect(() => {
    const name = browserTitle(press.name);
    const toast = noticeDoor.add(
      noticeDoor.stacked({
        type: "warning",
        timeout: 0,
        data: { standing: true },
        title: `We can't tell yet if ${name} is signed out`,
        actionProps: {
          children: (
            <SpinnerOver waitsFor={press.state === "ending" ? "Signing out" : undefined}>
              Try again
            </SpinnerOver>
          ),
          disabled: press.state === "ending",
          onClick: () => void end?.(id),
        },
      }),
    );
    return () => {
      noticeDoor.close(toast);
    };
  }, [id, press, end]);
  return null;
}
