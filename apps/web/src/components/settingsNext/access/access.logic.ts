/**
 * The press key of one change on one place: a person's chip there (their membership id), or
 * `ADD_TROUBLE` for people added to it. Its saving and its trouble are kept by it.
 */
export const placeKey = (projectId: string, key: string) => `${projectId}:${key}`;
