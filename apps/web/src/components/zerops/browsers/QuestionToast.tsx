import { useEffect } from "react";
import { BrowserCode } from "~/components/ui/browser-code";
import { noticeDoor } from "~/lib/notices";
import { BrowserActions } from "./BrowserActions";
import { browserTitle, comparePresses, COMPARE_WORDS, type Reader } from "./browserDisplay";

export function QuestionToast({
  question,
  reader,
}: {
  readonly question: Reader["questions"][number];
  readonly reader: Reader;
}) {
  const id = "browser-" + question.id;
  const { confirm, end } = reader;
  const press = reader.presses.get(question.id);
  useEffect(() => {
    noticeDoor.add({
      id,
      ...noticeDoor.stacked({
        type: "warning",
        timeout: 0,
        data: { standing: true },
        title: "A new browser signed in as you: " + browserTitle(question.name),
        description: (
          <span className="grid gap-2">
            {COMPARE_WORDS}
            <span className="flex flex-wrap items-center justify-between gap-2">
              <BrowserCode code={question.code} />
              <BrowserActions
                name={browserTitle(question.name)}
                press={press}
                {...comparePresses(question, { confirm, end })}
              />
            </span>
          </span>
        ),
      }),
    });
  }, [id, question, confirm, end, press]);
  useEffect(
    () => () => {
      noticeDoor.close(id);
    },
    [id],
  );
  return null;
}
