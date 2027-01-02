import { DESKTOP_RELEASES, MAC_BUILDS } from "@t3tools/shared/desktopReleases";

import { appBasePath } from "~/basePath";
import { ConnectStep } from "../settings/ConnectFlow";
import { Button } from "../ui/button";
import { CopyLine } from "../ui/copy-line";
import { Page } from "../ui/page";
import { PageHeader } from "../ui/page-header";
import { PictureFrame } from "../ui/picture-frame";
import { Section } from "../ui/section";
import { Text } from "../ui/text";

const INSTALL_LINE = "curl -fsSL https://mate.zerops.io/install-mac.sh | sh";

const download = (build: keyof typeof MAC_BUILDS) =>
  `${DESKTOP_RELEASES}/latest/download/${MAC_BUILDS[build]}`;

/** What the person sees on their Mac at a step, as macOS 27 draws it (`public/install-mac`). */
function StepPicture({
  name,
  alt,
  width,
  height,
}: {
  readonly name: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}) {
  return (
    <PictureFrame className="w-fit max-w-full">
      <img
        alt={alt}
        className="h-auto max-w-full"
        height={height}
        src={`${appBasePath()}/install-mac/${name}.webp`}
        width={width}
      />
    </PictureFrame>
  );
}

/**
 * How to get the Mac app (`/mac`), read signed out: the team shares its address. The line in
 * Terminal comes first, since a file it downloads carries no quarantine and macOS asks nothing;
 * the same app downloaded in a browser needs the person's word in System Settings.
 */
export function MacInstallPage() {
  return (
    <div className="h-full overflow-y-auto">
      <Page render={<main />} width="column">
        <PageHeader line="For macOS 13 or newer." title="Zerops Mate for Mac" />
        <Section help={null} title="Install">
          <ol className="grid gap-8">
            <ConnectStep
              help="Press Command and Space, type Terminal and press Return."
              n={1}
              title="Open Terminal"
            />
            <ConnectStep n={2} title="Paste this line and press Return">
              <CopyLine label="the command" value={INSTALL_LINE} wrap />
              <StepPicture
                alt="The line pasted in Terminal"
                height={180}
                name="terminal"
                width={540}
              />
            </ConnectStep>
            <ConnectStep
              help="Mate opens by itself. Use the Zerops account you use in the browser."
              n={3}
              title="Sign in"
            >
              <StepPicture
                alt="The Mate window asking to sign in"
                height={334}
                name="app"
                width={540}
              />
            </ConnectStep>
          </ol>
        </Section>
        <Section
          help={null}
          line="More steps, because macOS stops apps that Apple hasn't checked."
          title="Or download the file"
        >
          <ol className="grid gap-8">
            <ConnectStep
              help="The Apple menu, About This Mac, says which chip you have."
              n={1}
              title="Download the app"
            >
              <div className="flex flex-wrap gap-2">
                <Button render={<a href={download("arm64")} />} size="sm" variant="secondary">
                  Apple chip
                </Button>
                <Button render={<a href={download("x64")} />} size="sm" variant="secondary">
                  Intel
                </Button>
              </div>
            </ConnectStep>
            <ConnectStep
              help="Open the downloaded file first if your browser left it zipped."
              n={2}
              title="Move Zerops Mate to Applications"
            />
            <ConnectStep help="Not Move to Trash." n={3} title="Open it and click Done">
              <StepPicture
                alt="macOS says Zerops Mate was not opened, with Move to Trash and Done"
                height={262}
                name="not-opened"
                width={240}
              />
            </ConnectStep>
            <ConnectStep
              help="Open System Settings, then Privacy & Security, and scroll down to Security."
              n={4}
              title="Click Open Anyway"
            >
              <StepPicture
                alt="The Security part of System Settings with Open Anyway beside Zerops Mate"
                height={365}
                name="open-anyway"
                width={450}
              />
            </ConnectStep>
            <ConnectStep n={5} title="Click Open Anyway once more">
              <StepPicture
                alt="macOS asks whether to open Zerops Mate, with Open Anyway in the middle"
                height={323}
                name="confirm"
                width={240}
              />
            </ConnectStep>
            <ConnectStep
              help="Mate opens. macOS won't ask again."
              n={6}
              title="Enter your Mac password"
            >
              <StepPicture
                alt="macOS asks for an administrator's name and password"
                height={354}
                name="password"
                width={240}
              />
            </ConnectStep>
          </ol>
        </Section>
        <Section help={null} title="Good to know">
          <Text render={<p />} variant="description">
            New versions download by themselves. Restart the app to use them.
          </Text>
          <Text render={<p />} variant="description">
            Notifications don't work in the app yet. For those, keep Mate open in your browser too.
          </Text>
        </Section>
      </Page>
    </div>
  );
}
