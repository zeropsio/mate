import type { ComponentType, ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";
import {
  HERO,
  HERO_ICON,
  HERO_TEXT,
  HERO_TITLE,
  HERO_WHY,
} from "~/components/zerops/project/pageLayout";
import { cn } from "~/lib/utils";

/**
 * A page's one next step above everything: what is broken, in a failed card with a danger dot and
 * its fix; or the next good step, in a wash with its icon. Its title, why, and its one press: the
 * page's one primary button, whose verb repeats the title's. On a phone the press stands under the
 * words.
 */
export function StepCard({
  icon: Icon,
  failing = false,
  title,
  why,
  action,
}: {
  /** The next good step's icon; a failing step has its danger dot instead. */
  readonly icon?: ComponentType<{ readonly className?: string }> | undefined;
  readonly failing?: boolean | undefined;
  readonly title: ReactNode;
  readonly why?: ReactNode;
  /** Its one press, a primary `Button`. */
  readonly action: ReactNode;
}) {
  return (
    <section aria-label="Next step" className="min-w-0" data-slot="step-card">
      <Card
        size="none"
        tone={failing ? "failed" : undefined}
        variant={failing ? "default" : "wash"}
      >
        <div className={HERO}>
          <span className={cn(HERO_ICON, !failing && "text-muted-foreground")}>
            {failing || Icon === undefined ? <Dot tone="danger" /> : <Icon className="size-5" />}
          </span>
          <div className={HERO_TEXT}>
            <h3 className={cn(HERO_TITLE, "break-words")}>{title}</h3>
            {why === undefined ? null : (
              <Text className={cn(HERO_WHY, "break-words")} render={<p />} variant="description">
                {why}
              </Text>
            )}
          </div>
          <div className="shrink-0 max-sm:col-start-2 max-sm:justify-self-start">{action}</div>
        </div>
      </Card>
    </section>
  );
}
