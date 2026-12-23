/**
 * The running app as a design's canvas sees it: the conversation's addresses (the browser tab's),
 * which copy it works in, and the presses that leave the canvas for the app or the composer.
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import type { LiveScreen } from "@t3tools/shared/design/model";
import { createContext, use, type ReactNode } from "react";

import type { PreparedAsk } from "../asks";

export interface DesignApp {
  /** The conversation's browser list (`browserAddressList`). */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly from: VersionsFrom;
  /** The application, for a wake's picture of its change. */
  readonly groupId: string | undefined;
  /** The Mate the canvas stands in: it reads a page of another site for the canvas. */
  readonly environmentId?: string | undefined;
  /** Opens a page in the side panel's browser tab. */
  readonly openSite: (url: string) => void;
  /** Asks the Mate to draw a live page as a screen of the design (never sends). */
  readonly drawAsScreen: (page: LiveScreen) => void;
  /** Opens the comparison of a page and the screen it was built from. */
  readonly compare: (page: LiveScreen) => void;
  /**
   * Asks about a page on the canvas (never sends): the person's words in the box, and behind the
   * design's chip what the Mate needs (the address, the picture, the element's selector).
   */
  readonly askAbout: (ask: PreparedAsk) => void;
}

const DesignAppContext = createContext<DesignApp | null>(null);

/** Stands the app beside the design for everything under it: the canvas's pages, the head's presses. */
export function DesignAppProvider(props: {
  readonly value: DesignApp;
  readonly children: ReactNode;
}) {
  return <DesignAppContext value={props.value}>{props.children}</DesignAppContext>;
}

/** The app beside the design; null where the canvas stands with no app (the kit's canvas). */
export const useDesignApp = (): DesignApp | null => use(DesignAppContext);
