import type { ComponentProps } from "react";
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { FailureDetails } from "~/components/ui/failure";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, SpecimenMatrix, Specimens } from "../Specimen";
import { variantsOf } from "../specimenLabel";

type AlertVariant = NonNullable<ComponentProps<typeof Alert>["variant"]>;
type AlertSurface = NonNullable<ComponentProps<typeof Alert>["surface"]>;

const VARIANTS = variantsOf<AlertVariant>({
  default: true,
  error: true,
  info: true,
  success: true,
  warning: true,
});
const SURFACES = variantsOf<AlertSurface>({
  default: true,
  glass: true,
  bare: true,
  tint: true,
  band: true,
  block: true,
});

function AlertSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock title="Variants and surfaces">
        <SpecimenMatrix
          rowProp="variant"
          rows={VARIANTS}
          columnProp="surface"
          columns={SURFACES}
          stretch
          render={(variant, surface) => (
            <div className="w-full">
              <Alert icon={<InfoIcon />} surface={surface} variant={variant}>
                <AlertTitle>The deploy finished</AlertTitle>
                <AlertDescription>storefront runs the build from 18:02.</AlertDescription>
                <AlertAction>
                  <Button size="sm" variant="secondary">
                    Open
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          )}
        />
      </SpecimenBlock>
      <SpecimenBlock title="Layouts and content">
        <SpecimenGrid size="lg">
          <Specimen
            label='layout="centered" variant="info"'
            note="Nothing there yet, and the way to start"
          >
            <div className="w-full max-w-80">
              <Alert icon={<InfoIcon />} layout="centered" variant="info">
                <AlertTitle>Nothing deployed yet</AlertTitle>
                <AlertDescription>Merge a change and the first build starts.</AlertDescription>
                <AlertAction>
                  <Button size="sm">Push now</Button>
                </AlertAction>
              </Alert>
            </div>
          </Specimen>
          <Specimen
            label='controlAlignment="first-line" variant="error"'
            note="Long words, its action on the first line"
          >
            <div className="w-full max-w-96">
              <Alert controlAlignment="first-line" icon={<CircleAlertIcon />} variant="error">
                <AlertTitle>The build failed</AlertTitle>
                <AlertDescription>
                  npm could not resolve a peer dependency of the storefront: @medusajs/ui wants
                  React 18 and the project pins React 19. Pin one of them, then deploy again.
                </AlertDescription>
                <AlertAction>
                  <Button size="sm" variant="secondary">
                    Show log
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          </Specimen>
          <Specimen
            label='surface="tint" variant="warning" · <FailureDetails>'
            note="What HQ found, its details folded"
          >
            <div className="w-full max-w-96">
              <Alert
                controlAlignment="first-line"
                icon={<TriangleAlertIcon />}
                surface="tint"
                variant="warning"
              >
                <AlertTitle>zerops.yaml names a build base that does not exist.</AlertTitle>
                <AlertDescription>
                  <p className="m-0">Next, for Nova: pick nodejs@22 and push again.</p>
                  <FailureDetails
                    fields={[
                      { label: "Where", value: "api · zerops.yaml" },
                      { label: "Rule", value: "/zerops/0/build/base" },
                    ]}
                  />
                </AlertDescription>
              </Alert>
            </div>
          </Specimen>
          <Specimen label='surface="tint" variant="error"' note="Its fix is the action">
            <div className="w-full max-w-96">
              <Alert controlAlignment="first-line" surface="tint" variant="error">
                <AlertTitle>It no longer merges cleanly</AlertTitle>
                <AlertAction>
                  <Button size="sm" variant="ghost">
                    Ask Nova to resolve it
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          </Specimen>
          <Specimen label='surface="block" variant="error"' note="A step's block under its row">
            <div className="w-full max-w-96">
              <Alert surface="block" variant="error">
                <div className="grid min-w-0 gap-2.5">
                  <p className="m-0">api failed on the platform.</p>
                  <div className="flex min-w-0 flex-wrap items-center gap-2 pt-0.5">
                    <Button size="sm" variant="primary">
                      Ask Lark to fix it
                    </Button>
                    <Button size="sm" variant="secondary">
                      Roll back to v0.4.0
                    </Button>
                  </div>
                </div>
              </Alert>
            </div>
          </Specimen>
          <Specimen
            label='surface="band" variant="warning"'
            note="Across the top of what it is about"
          >
            <div className="w-full max-w-96 overflow-hidden rounded-card border bg-popover">
              <Alert icon={<TriangleAlertIcon />} surface="band" variant="warning">
                <AlertTitle>Codex isn't signed in</AlertTitle>
                <AlertDescription>Sign in on its setup page, then pick it again.</AlertDescription>
              </Alert>
              <div className="h-24" />
            </div>
          </Specimen>
          <Specimen label='surface="band" edge="bottom" variant="error"' note="At a card's foot">
            <div className="w-full max-w-96 overflow-hidden rounded-card border bg-card">
              <div className="h-24" />
              <Alert edge="bottom" icon={<CircleAlertIcon />} surface="band" variant="error">
                The machine's readings stopped: the server stopped answering.
              </Alert>
            </div>
          </Specimen>
          <Specimen label="<AlertDescription>" note="No icon, a description only">
            <div className="w-full max-w-80">
              <Alert>
                <AlertDescription>
                  The preview sleeps after an hour without visits.
                </AlertDescription>
              </Alert>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "alert",
  title: "Alert",
  purpose: "A standing notice in the flow: what happened and what can fix it.",
  group: "Kit",
  kind: "Feedback",
  source: "apps/web/src/components/ui/alert.tsx",
  render: () => <AlertSpecimens />,
});
