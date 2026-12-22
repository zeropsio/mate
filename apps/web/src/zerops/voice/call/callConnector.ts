/** What stands in for OpenAI's line on a page without one (a design flow); `null`: the real line. */
import { create } from "zustand";

import type { ConnectCall } from "./callEngine";

export const useCallConnector = create<{ readonly connect: ConnectCall | null }>(() => ({
  connect: null,
}));
