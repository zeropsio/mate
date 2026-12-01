import { useAppAddresses } from "~/zerops/useAppAddresses";

import { addressReaders } from "./useConversationAddresses";

/** Wire the application address projection to the web's existing readers. */
export function useApplicationAddresses(
  groupId: string,
  application: Parameters<typeof useAppAddresses>[1],
) {
  return useAppAddresses(groupId, application, addressReaders);
}
