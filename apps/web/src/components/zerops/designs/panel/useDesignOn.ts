/**
 * Whether this person draws designs: its Labs switch in Settings, on until they turn it off. While it
 * is off no way into a design shows, an open Design tab closes, and no message carries a design.
 */
import { useClientSettings } from "~/hooks/useSettings";

export function useDesignOn(): boolean {
  return useClientSettings((settings) => settings.designCanvas);
}
