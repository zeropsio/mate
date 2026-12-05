/** Holds the conversation from the start of a send until that send settles. */
export function createConversationSendFlights() {
  const flights = new Set<string>();
  const listeners = new Set<() => void>();
  const has = (threadKey: string) => flights.has(threadKey);
  const publish = () => listeners.forEach((listen) => listen());
  return {
    has,
    subscribe(listen: () => void) {
      listeners.add(listen);
      return () => {
        listeners.delete(listen);
      };
    },
    begin(threadKey: string) {
      if (has(threadKey)) return null;
      flights.add(threadKey);
      publish();
      return () => {
        flights.delete(threadKey);
        publish();
      };
    },
  };
}
