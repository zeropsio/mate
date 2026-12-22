/**
 * Whether this person sees Adobe Express: its Labs switch in Settings, off until they turn it on, in
 * a build with Adobe's key. While it is off, no way into Adobe Express shows and no conversation is
 * read for it.
 */
import { useClientSettings } from "~/hooks/useSettings";
import { expressClientId } from "./expressSdk";

export function useExpressOn(): boolean {
  const switchedOn = useClientSettings((settings) => settings.adobeExpressPanel);
  return switchedOn && expressClientId !== null;
}
