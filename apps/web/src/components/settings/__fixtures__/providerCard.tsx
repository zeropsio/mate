import {
  ProviderDriverKind,
  type ProviderInstanceEnvironmentVariable,
  ProviderInstanceId,
} from "@t3tools/contracts";

import { ProviderInstanceCard } from "../ProviderInstanceCard";
import { getDriverOption } from "../providerDriverMeta";
import { SettingResetButton } from "../settingsLayout";

const ignore = () => {};
const claude = ProviderDriverKind.make("claudeAgent");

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
    onChange={() => Promise.resolve(true)}
  />
);
