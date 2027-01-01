import { expect, it } from "vitest";
import { profiles, workload, validateWorkloadFixture, claimProofPayload, executionStart } from "../../benchmarks/workloads.mjs";

it("compares every immutable proof field independently of JSON object key order", () => {
  const proof = { id: "claim", offerId: "offer", referenceCode: "reference", confirmedAt: "2026-10-29T12:00:00.000Z" };
  const reordered = { confirmedAt: proof.confirmedAt, referenceCode: proof.referenceCode, offerId: proof.offerId, id: proof.id };
  expect(claimProofPayload(proof)).toBe(claimProofPayload(reordered));
  for (const field of ["id", "offerId", "referenceCode", "confirmedAt"])
    expect(claimProofPayload({ ...proof, [field]: "changed" })).not.toBe(claimProofPayload(proof));
});

const now = Date.UTC(2026, 9, 15);
it("keeps the original full-session lifetime gate through summary initialization without accepting stale runs", () => {
  const profile = workload("polling");
  const value = fixture("polling");
  for (const actor of [value.owner, ...value.actors]) actor.expiresAt = now / 1000 + profile.deadlineSeconds + 125;
  const summaryTime = now + 65000;
  expect(() => validateWorkloadFixture(value, "polling", "a".repeat(64), executionStart(String(now), profile, summaryTime))).not.toThrow();
  expect(() => validateWorkloadFixture(value, "polling", "a".repeat(64), summaryTime)).toThrow("lasting beyond");
  for (const start of [undefined, "NaN", String(now + 1), String(now - 131000)])
    expect(() => executionStart(start, profile, now)).toThrow("runner-assigned");
});
const identity = (index: number) => ({ id: `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
  expiresAt: now / 1000 + 3600, cookies: [{ name: "sb-aaaaaaaaaaaaaaaaaaaa-auth-token", value: "offline-fixture" }] });
function fixture(name = "smoke") {
  return { version: 1, runId: "nextin-bench-offline-test", targetFingerprint: "a".repeat(64),
    appCommit: "b".repeat(40), appOrigin: "http://localhost:3200", scenario: name,
    drop: { id: "00000000-0000-4000-8000-000000009999", slug: "nextin-bench-offline-test-smoke", offerId: "00000000-0000-4000-8000-000000009998" },
    owner: identity(9999), actors: Array.from({ length: workload(name).actors }, (_, index) => identity(index)) };
}

it.each(Object.keys(profiles))("accepts a distinct, unexpired fixture for bounded %s", name => {
  expect(validateWorkloadFixture(fixture(name), name, "a".repeat(64), now)).toBe(profiles[name as keyof typeof profiles]);
});
it("keeps sustained requests independent of response time and fresh joins distinct", () => {
  const sustained = workload("sustained");
  expect(sustained.executor.executor).toBe("constant-arrival-rate");
  expect(sustained.actors).toBe(sustained.freshJoins);
  const value = fixture("sustained");
  value.actors[999] = value.actors[0];
  expect(() => validateWorkloadFixture(value, "sustained", "a".repeat(64), now)).toThrow("distinct");
});
it("rejects unapproved targets, unrelated launches and injected routes", () => {
  expect(() => validateWorkloadFixture(fixture(), "smoke", "c".repeat(64), now)).toThrow("approved isolated");
  const value = fixture();
  value.drop.slug = "unrelated-development-launch";
  expect(() => validateWorkloadFixture(value, "smoke", "a".repeat(64), now)).toThrow("belong");
  value.drop.slug = "nextin-bench-offline-test-smoke/../../dashboard";
  expect(() => validateWorkloadFixture(value, "smoke", "a".repeat(64), now)).toThrow("belong");
});
it("rejects expired sessions before creating partial measured traffic", () => {
  const value = fixture("sequential");
  value.actors[99].expiresAt = now / 1000 + 100;
  expect(() => validateWorkloadFixture(value, "sequential", "a".repeat(64), now)).toThrow("lasting beyond");
});
it("rejects missing actors, missing offers, cookie injection and unknown scenarios", () => {
  const value = fixture();
  value.actors.pop();
  expect(() => validateWorkloadFixture(value, "smoke", "a".repeat(64), now)).toThrow("exact verified actor budget");
  const claim = fixture("claims");
  claim.drop.offerId = "";
  expect(() => validateWorkloadFixture(claim, "claims", "a".repeat(64), now)).toThrow("real recipient offer");
  const injected = fixture();
  injected.actors[0].cookies[0].value = "cookie; injected=value";
  expect(() => validateWorkloadFixture(injected, "smoke", "a".repeat(64), now)).toThrow("valid SSR");
  expect(() => workload("__proto__")).toThrow("known bounded");
});
