import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { FRAME, run } from "~/design/crew-task.fixtures";
import { Popover } from "~/components/ui/popover";
import { stillCrew } from "~/components/ask/__fixtures__/crewTask";
import { CrewAtTask } from "~/components/ask/CrewAtTask";
import { CrewChangeSheet } from "~/components/ask/CrewChangeSheet";
import type { CrewCardActions } from "~/components/ask/crewOnCard.logic";

const REFUSED = "This answers an earlier question. Clear the field to write a new answer.";

const actions: CrewCardActions = {
  onPress: () => {},
  onReply: () => {},
  onMenu: () => {},
  onPiece: () => {},
  faces: FRAME.faces,
};

/** How often the refusal is read on it, and whether it stands after the answer's field. */
const reads = (drawn: ReactNode) => {
  const html = renderToStaticMarkup(drawn);
  const field = html.indexOf("<input");
  return {
    times: html.split(REFUSED).length - 1,
    underField: field >= 0 && html.indexOf(REFUSED) > field,
  };
};

const surfaces = (card: Parameters<typeof stillCrew>[0]) => {
  const crew = stillCrew(card, FRAME)!;
  return {
    sheet: reads(
      <CrewChangeSheet
        actions={actions}
        app={FRAME.app}
        brief={null}
        crew={crew}
        mate={FRAME.mate}
        onClose={() => {}}
        reader={FRAME.reader}
        refused={REFUSED}
        title={FRAME.task}
        usage={[]}
      />,
    ),
    corner: reads(
      <Popover>
        <CrewAtTask
          actions={actions}
          crew={crew}
          refused={REFUSED}
          task={{ mark: null, title: FRAME.task, onOpen: () => {} }}
        />
      </Popover>,
    ),
  };
};

// witness: apps/web/src/components/ask/CrewWorker.tsx | crew.reply?.kind === "answer" → crew.reply?.kind === "tell"
it("AK-QUESTIONEMPHASIS: A crew card renders question emphasis, preserves link destinations and choice numbers, and keeps its action heading plain; breaks: the reader cannot tell which endpoint or numbered choice to use", () => {
  const crew = stillCrew({ run: run("choice") }, FRAME)!;
  const notice = {
    ...crew.notice!,
    words: "**Answer**",
    about:
      "Keep **the old copy**? Use [this endpoint](https://example.test/v2)?\n\n1. Keep\n2. Replace",
  };
  const html = renderToStaticMarkup(
    <Popover>
      <CrewAtTask
        actions={actions}
        crew={{ ...crew, notice }}
        refused={null}
        task={{ mark: null, title: FRAME.task, onOpen: () => {} }}
      />
    </Popover>,
  );
  expect(html).toContain("**Answer**");
  expect(html).toContain("Keep <strong>the old copy</strong>?");
  expect(html).toContain("Use [this endpoint](https://example.test/v2)?");
  expect(html).toContain("1. Keep");
  expect(html).toContain("2. Replace");
});

// witness: apps/web/src/components/ask/CrewChangeSheet.tsx |           {pressRefused(refused)} →           {null}
it("AK-SHEETREFUSAL: A press on a crew the Mate refused says why once on the crew's sheet and on its list in the Mate's bar, under the answer's field where the crew asks; breaks: an answer to an earlier question is refused there in silence and the reader presses again", () => {
  const asks = surfaces({ run: run("choice") });
  const works = surfaces({ run: run("working") });
  expect(asks).toEqual({
    sheet: { times: 1, underField: true },
    corner: { times: 1, underField: true },
  });
  expect([works.sheet.times, works.corner.times]).toEqual([1, 1]);
});
