/** What the page and its line say where the person's computers close when somebody comes in. */
import { useMemo } from "react";

import { useBrowsers } from "../../zerops/browsers";
import { useMateEntries } from "../../zerops/useMateEntries";
import { browserTitle } from "./browsers/browserDisplay";
import { closesOf, type ComputerCloses } from "./computer.logic";

export function useComputerCloses(projectId: string | undefined): ComputerCloses | undefined {
  const { pages } = useMateEntries(projectId ?? "", 1);
  const { rows } = useBrowsers();
  const read = pages[0]?.read;
  const page = read?.state === "known" ? read.page : undefined;
  return useMemo(
    () =>
      closesOf(
        page,
        rows.filter(({ known, own }) => known && !own).map(({ name }) => browserTitle(name)),
      ),
    [page, rows],
  );
}
