/**
 * The project's automated Mates on its page: a section of their own under its Mates, their rows
 * alone in its card, and at its head what is theirs alone — where this project's tasks come from,
 * and what the organization lets them run on and spend (`settings`, for who may set it). Adding one
 * is *Add a Mate*'s, in its dialog's first setting. A project with none has no section:
 * the first ones bring it, a moment after their Add has landed on the page.
 */
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, type ReactElement, type ReactNode } from "react";

import { PageRows } from "~/components/settingsNext/pageRows";
import { Section, SectionLink } from "~/components/ui/section";
import { AUTOMATED_MATES_ID, AUTOMATED_MATES_SHOWN } from "~/zerops/newMate";

import { SOURCES_WORDS } from "../projectAutomation/projectAutomation.logic";
import { AUTOMATED_MATES_TITLE, AutomatedMatesHelp } from "./projectHelp";

export function AutomatedMates({
  groupId,
  count,
  settings,
  children,
}: {
  readonly groupId: string;
  readonly count: number;
  /** Settings › Automation, as the link it renders as, for who may open it. */
  readonly settings: ReactElement | undefined;
  /** Their rows. */
  readonly children: ReactNode;
}) {
  const section = useRef<HTMLElement>(null);
  // An Add led here before the section was there to be shown.
  useEffect(() => {
    if (window.location.hash === `#${AUTOMATED_MATES_ID}`)
      section.current?.scrollIntoView(AUTOMATED_MATES_SHOWN);
  }, []);
  return (
    <Section
      action={
        // On a phone a line of their own under the title, their first letter on its edge.
        <span className="flex items-center gap-1 max-sm:-ms-2 max-sm:w-screen max-sm:max-w-full">
          <SectionLink
            render={
              <Link params={{ groupId }} search={{ sub: "sources" }} to="/group/$groupId/board" />
            }
          >
            {SOURCES_WORDS.name}
            <ChevronRightIcon aria-hidden="true" />
          </SectionLink>
          {settings === undefined ? null : (
            <SectionLink render={settings}>
              Model and budget
              <ChevronRightIcon aria-hidden="true" />
            </SectionLink>
          )}
        </span>
      }
      className="scroll-mt-6"
      count={count > 1 ? count : undefined}
      data-zerops-surface="automated-mates"
      help={<AutomatedMatesHelp />}
      id={AUTOMATED_MATES_ID}
      ref={section}
      title={AUTOMATED_MATES_TITLE}
    >
      <PageRows aria-label={AUTOMATED_MATES_TITLE}>{children}</PageRows>
    </Section>
  );
}
