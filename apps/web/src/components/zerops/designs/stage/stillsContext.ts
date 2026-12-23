/** The pictures of the open design's pages, as the stage reads them; none: every page its ground. */
import { createContext } from "react";

import type { PageStills } from "./pageStills";

export const PageStillsContext = createContext<PageStills | null>(null);
