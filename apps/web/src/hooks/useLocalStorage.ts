import * as Schema from "effect/Schema";
import { useMemo } from "react";

import { storedValue } from "../lib/storedState";
import { accountLocalStorage } from "../zerops/accountLifetime";

export const getLocalStorageItem = <T, E>(key: string, schema: Schema.Codec<T, E>): T | null =>
  storedValue(key, Schema.NullOr(schema), null).read();

export const setLocalStorageItem = <T, E>(key: string, value: T, schema: Schema.Codec<T, E>) => {
  accountLocalStorage.setItem(key, Schema.encodeSync(Schema.fromJsonString(schema))(value));
};

export const removeLocalStorageItem = accountLocalStorage.removeItem;

export function useLocalStorage<T, E>(
  key: string,
  initialValue: T,
  schema: Schema.Codec<T, E>,
): [T, (value: T | ((val: T) => T)) => void] {
  const preference = useMemo(
    () => storedValue(key, schema, initialValue),
    [initialValue, key, schema],
  );
  return preference.useValue();
}
