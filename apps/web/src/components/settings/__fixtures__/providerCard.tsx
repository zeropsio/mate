import {
  ProviderDriverKind,
  type ProviderInstanceEnvironmentVariable,
  ProviderInstanceId,
} from "@t3tools/contracts";

import { ProviderInstanceCard } from "../ProviderInstanceCard";
import { getDriverOption } from "../providerDriverMeta";
import type { EnvironmentDoor } from "../providerEnvironmentEditor.logic";
import { SettingResetButton } from "../settingsLayout";

const ignore = () => {};
const claude = ProviderDriverKind.make("claudeAgent");
/** A Mate that takes no variable: what a person types stays, with its reason. */
const door: EnvironmentDoor = {
  save: () => Promise.resolve({ kind: "refused", reason: "This Mate could not store the key." }),
  read: () => Promise.resolve(null),
  pause: () => Promise.resolve(),
  refusedUnseen: ignore,
};

/** Claude's settings, changed from their defaults, with one model a person added. */
export const ChangedProviderCard = ({
  environment = [],
}: {
  readonly environment?: ReadonlyArray<ProviderInstanceEnvironmentVariable>;
}) => (
  <ProviderInstanceCard
    driverOption={getDriverOption(claude)}
    favoriteModels={[]}
    headerAction={<SettingResetButton label="Claude provider settings" onClick={ignore} whole />}
    hiddenModels={[]}
    instance={{ driver: claude, enabled: true, environment, config: { customModels: ["kimi-k3"] } }}
    instanceId={ProviderInstanceId.make("claudeAgent")}
    liveProvider={undefined}
    mode="editor"
    name="Claude"
    modelOrder={[]}
    onFavoriteModelsChange={ignore}
    onHiddenModelsChange={ignore}
    onModelOrderChange={ignore}
    onChange={ignore}
    variables={{ key: "claude", door }}
  />
);
