import { expect, it } from "vitest";
import { validateFixturePlan } from "../../benchmarks/fixtures.mjs";
import { assertInventory } from "../../benchmarks/observe.mjs";

const ownerId = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const plan = () => ({ id, ownerId, slug: "nextin-bench-offline-fixture", mode: "empty", visitorIds: [] as string[] });
it("rejects unrelated deletion/seed scopes, fabricated duplicate membership and excess seed budgets", () => {
  expect(() => validateFixturePlan(plan())).not.toThrow();
  expect(() => validateFixturePlan({ ...plan(), slug: "development-launch" })).toThrow("scoped");
  expect(() => validateFixturePlan({ ...plan(), mode: "claims", visitorIds: [ownerId] })).toThrow("scoped");
  expect(() => validateFixturePlan({ ...plan(), mode: "claims", visitorIds: [id, id] })).toThrow("scoped");
  expect(() => validateFixturePlan({ ...plan(), mode: "waiting", visitorIds: Array(1001).fill(id) })).toThrow("scoped");
});
const valid = () => ({ capacity: 2, active: 1, claims: 1, entries: 3, visitors: 3, numbers: 3,
  max_number: 3, next_entry_number: 4, confirmed: 1, claimed_offers: 1, claimed_entries: 1, invalid_claims: 0, fifo_violations: 0 });
it("accepts consistent snapshots while rejecting overselling, duplicate claims and queue corruption", () => {
  expect(() => assertInventory(valid())).not.toThrow();
  for (const mismatch of [{ active: 2 }, { visitors: 2 }, { numbers: 2 }, { next_entry_number: 5 },
    { claimed_offers: 0 }, { claimed_entries: 0 }, { confirmed: 0 }, { invalid_claims: 1 }, { fifo_violations: 1 }])
    expect(() => assertInventory({ ...valid(), ...mismatch })).toThrow("invariant failed");
});
