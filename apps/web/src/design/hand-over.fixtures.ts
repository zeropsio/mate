const colleague = {
  userId: "lee",
  name: "Lee Vale",
  detail: "lee@shop.example · Works on this project",
};
const reader = {
  userId: "kim",
  name: "Kim Dale",
  detail: "kim@shop.example · Read access to this project",
  refused: "Can't open this Mate: only read access to its project",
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
  healthy: { ...shared, candidates: [colleague, reader] },
  refused: { ...shared, candidates: [owner, colleague, reader] },
  chief: { ...shared, candidates: [], chiefStays: true },
};
