const colleague = {
  userId: "lee",
  name: "Lee Vale",
  detail: "lee@shop.example · Read access to this project",
};
const owner = { userId: "ada", name: "Ada Lane", detail: "ada@shop.example · Owner" };
const shared = {
  projectName: "Wren",
  error: null,
  pending: false,
  onCancel: () => {},
  onOpenChange: () => {},
  onSubmit: () => {},
};

export const handOverFixtures = {
  healthy: { ...shared, candidates: [colleague] },
  refused: { ...shared, candidates: [owner, colleague] },
};
