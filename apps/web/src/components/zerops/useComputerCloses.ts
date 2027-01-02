/** What the page and its line say where the person's computers close when somebody comes in. */
import { useMemo } from "react";

import { useMateEntries } from "../../zerops/useMateEntries";
import { closesOf, type ComputerCloses } from "./computer.logic";

export function useComputerCloses(projectId: string | undefined): ComputerCloses | undefined {
  const { pages } = useMateEntries(projectId ?? "", 1);
  const read = pages[0]?.read;
  const page = read?.state === "known" ? read.page : undefined;
  return useMemo(() => closesOf(page), [page]);
}
