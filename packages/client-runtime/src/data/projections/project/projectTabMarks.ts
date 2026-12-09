/**
 * Where on a project's page something needs a person: the worst tone inside each tab, which the
 * tab carries as its dot. Places reads its rows (`placeRows`).
 *
 * @module data/projections/project/projectTabMarks
 */
import type { ProjectionReads } from "../../store.ts";
import type { ApplicationFlowKey } from "../applicationFlow.ts";
import { placeRowsOfApplication, type PlaceRowsRead } from "../place/placeRows.ts";

/** A tab's dot: something inside failed, or something waits on a person. */
export type TabMark = "danger" | "warning";

/** Each tab's mark; a tab with nothing that needs a person, or still read, has none. */
export interface ProjectTabMarks {
  readonly places: TabMark | undefined;
}

const RANK = { danger: 2, warning: 1 } as const;

/** The worst of the marks inside, none while nothing inside needs a person. */
function worst(marks: ReadonlyArray<TabMark | undefined>): TabMark | undefined {
  return marks.reduce<TabMark | undefined>(
    (top, mark) =>
      mark === undefined ? top : top === undefined || RANK[mark] > RANK[top] ? mark : top,
    undefined,
  );
}

/** The tabs' marks over what each tab holds; none for a tab whose rows are still read. */
export function tabMarksOf(input: { readonly places: PlaceRowsRead }): ProjectTabMarks {
  const { places } = input;
  return {
    places:
      places.read === "reading"
        ? undefined
        : worst(
            places.rows.flatMap(({ state, cause }) => [
              state?.tone === "danger" || state?.tone === "warning" ? state.tone : undefined,
              cause === undefined ? undefined : "danger",
            ]),
          ),
  };
}

/** `project.tabMarks` · Which of the page's tabs hold something that needs a person? */
export function tabMarksOfApplication(
  read: ProjectionReads,
  key: ApplicationFlowKey,
): ProjectTabMarks {
  return tabMarksOf({ places: placeRowsOfApplication(read, key) });
}
