/** The delete dialog of Wren, whose project moved: `last` where it was the application's last. */
export const deleteWrenWords = (last: boolean) => ({
  title: "Delete Wren?",
  body:
    "This removes Wren from this organization. Nothing is deleted in the organization that has the project now. Its open Drafts here will close." +
    (last
      ? " Everyone in the organization will be able to read this application's code and changes. To avoid that, delete the application."
      : ""),
  submit: "Delete Wren",
  pending: "Deleting…",
});
