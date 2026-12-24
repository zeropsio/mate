/**
 * A page's trail, outermost first — Overview / Production — each step but the last a press that
 * opens the page it names (`pageTrail`).
 */
import { useNavigate } from "@tanstack/react-router";
import { Fragment, useMemo, type CSSProperties } from "react";

import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../../WorkspaceBreadcrumb";
import { InlineButton } from "../../ui/button";
import { pageTrail } from "./Crumbs.logic";
import { InPhoneBar } from "./PhoneBar";

/** One step of a trail: its words, and the press that opens its page; none on the page itself. */
export interface Crumb {
  readonly label: string;
  readonly onClick?: (() => void) | undefined;
}

/**
 * A page's trail as crumbs, each step's press navigating to its page. Props as `pageTrail`: `here`
 * (the page's own name; `undefined` while unread).
 */
export function usePageTrail(input: { readonly here?: string | undefined }): ReadonlyArray<Crumb> {
  const navigate = useNavigate();
  const { here } = input;
  return useMemo(
    () =>
      pageTrail({ here }).map(({ label, to }) => ({
        label,
        onClick:
          to === undefined
            ? undefined
            : () => {
                void navigate({ to: "/zerops" });
              },
      })),
    [here, navigate],
  );
}

/**
 * What a page's transition carries of a trail on its own (`foundation.css`): each step's words and
 * the mark before it, by their place in the trail. The press around the words stays with the page.
 */
const crumbLayer = (name: string) => ({
  "data-crumb-layer": "",
  style: { "--crumb-layer": `crumb-${name}` } as CSSProperties,
});

/** Props: `trail` (from `usePageTrail`, or any `Crumb`s). The last step without `onClick` is the page. */
export function Crumbs({ trail }: { readonly trail: ReadonlyArray<Crumb> }) {
  return (
    // From one page to the next the steps both share hold still and only the last one changes.
    <WorkspaceBreadcrumb ariaLabel="Breadcrumb" className="page-crumbs min-w-0">
      {trail.map((crumb, index) => (
        <Fragment key={`${String(index)}:${crumb.label}`}>
          {index === 0 ? null : (
            <WorkspaceBreadcrumbSeparator {...crumbLayer(`${String(index)}-mark`)} />
          )}
          <WorkspaceBreadcrumbItem className="min-w-0 shrink" current={crumb.onClick === undefined}>
            {crumb.onClick === undefined ? (
              <span aria-current="page" className="min-w-0 truncate" {...crumbLayer(String(index))}>
                {crumb.label}
              </span>
            ) : (
              <InlineButton className="min-w-0" onClick={crumb.onClick} tone="muted">
                <span className="min-w-0 truncate" {...crumbLayer(String(index))}>
                  {crumb.label}
                </span>
              </InlineButton>
            )}
          </WorkspaceBreadcrumbItem>
        </Fragment>
      ))}
    </WorkspaceBreadcrumb>
  );
}

/**
 * A page's trail where it heads the page (`PageHeader`'s `trail`): none where it is empty; on a
 * phone, the frame's bar, beside the menu's button.
 */
export function PageTrail({ trail }: { readonly trail: ReadonlyArray<Crumb> | undefined }) {
  if (trail === undefined || trail.length === 0) return null;
  return (
    <InPhoneBar>
      <Crumbs trail={trail} />
    </InPhoneBar>
  );
}
