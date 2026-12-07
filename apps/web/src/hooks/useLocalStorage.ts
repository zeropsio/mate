import * as Schema from "effect/Schema";

import { accountLocalStorage } from "../zerops/accountLifetime";

export const setLocalStorageItem = <T, E>(key: string, value: T, schema: Schema.Codec<T, E>) => {
  accountLocalStorage.setItem(key, Schema.encodeSync(Schema.fromJsonString(schema))(value));
};

export const removeLocalStorageItem = accountLocalStorage.removeItem;
