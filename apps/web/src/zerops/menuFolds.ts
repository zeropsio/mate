import { onAccountLifetimeClose, onAccountLifetimeOpen } from "./accountLifetime";
import { createAccountProjectFoldsStore } from "./collapsedProjects";

const menuFolds = createAccountProjectFoldsStore();

/** The tree and rail share the account's fold preference even while one is unmounted. */
export const useMenuFolds = menuFolds.useFolds;

onAccountLifetimeOpen(menuFolds.load);
onAccountLifetimeClose(menuFolds.clear);
