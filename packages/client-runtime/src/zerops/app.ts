/**
 * The Zerops app an account was made in and its e-mails link back to. Zerops records it once, as
 * the user's `createdByApp`, and sends invitation, verification, password-recovery and sign-in
 * links to HQ with `?app=` in lower case; a null `app` means `PLATFORM`.
 */
export type ZeropsApp = "PLATFORM" | "MATE" | "BOX";
