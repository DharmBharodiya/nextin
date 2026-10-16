import { expect, it } from "vitest";
import { measuredMetrics, verifyScenarioResult } from "../../benchmarks/results.mjs";
import { workload } from "../../benchmarks/workloads.mjs";

it("leaves unavailable metrics unavailable instead of inventing zero errors or latency", () => {
  const metrics = measuredMetrics(null);
  expect(metrics.requests).toBeNull();
  expect(metrics.httpErrorRate).toBeNull();
  expect(metrics.p99ms).toBeNull();
  expect(() => verifyScenarioResult("smoke", workload("smoke"), { entries: 0 }, { entries: 3 }, metrics, new Set())).toThrow("Missing measurements");
});
it("preserves actual tail latency and error values from a raw summary", () => {
  const metrics = measuredMetrics({ state: { testRunDurationMs: 10000 }, metrics: {
    http_reqs: { values: { count: 3, rate: 0.3 } }, http_req_duration: { values: { med: 100, "p(95)": 250, "p(99)": 300 } },
    http_req_failed: { values: { rate: 0.2 } }, application_errors: { values: { rate: 0 } },
  } });
  expect(metrics).toMatchObject({ requests: 3, requestsPerSecond: 0.3, p50ms: 100, p95ms: 250, p99ms: 300, httpErrorRate: 0.2, durationSeconds: 10 });
  expect(() => verifyScenarioResult("smoke", workload("smoke"), { entries: 0 }, { entries: 3 }, metrics, new Set())).toThrow("nonzero");
});
const metrics = () => ({ ...measuredMetrics(null), requests: 1000, requestsPerSecond: 16, p50ms: 100, p95ms: 200, p99ms: 300, httpErrorRate: 0,
  applicationErrorRate: 0, newJoins: 1000, duplicateJoins: 0, droppedIterations: 0 });
it("rejects retry-inflated join counts, dropped arrivals and HTTP-only admission throughput", () => {
  expect(() => verifyScenarioResult("sustained", workload("sustained"), { entries: 0 }, { entries: 1000 }, metrics(), new Set())).not.toThrow();
  expect(() => verifyScenarioResult("sustained", workload("sustained"), { entries: 0 }, { entries: 999 }, metrics(), new Set())).toThrow("persisted");
  expect(() => verifyScenarioResult("sustained", workload("sustained"), { entries: 0 }, { entries: 1000 }, { ...metrics(), droppedIterations: 1 }, new Set())).toThrow("arrival rate");
  expect(() => verifyScenarioResult("admission", workload("admission"), { offers: 0 }, { offers: 100, active: 100 }, { ...metrics(), requests: 100 }, new Set())).toThrow("persisted offer");
});
it("requires one durable claim and the same proof on every successful retry", () => {
  const claimMetrics = { ...metrics(), requests: 100, createdClaims: 1, retriedClaims: 99, claimProofSamples: 100 };
  expect(() => verifyScenarioResult("claims", workload("claims"), { claims: 0 }, { claims: 1 }, claimMetrics, new Set(["same-proof-hash"]))).not.toThrow();
  expect(() => verifyScenarioResult("claims", workload("claims"), { claims: 0 }, { claims: 1 }, claimMetrics, new Set(["proof-a", "proof-b"]))).toThrow("identical proof");
  expect(() => verifyScenarioResult("claims", workload("claims"), { claims: 0 }, { claims: 2 }, claimMetrics, new Set(["same"]))).toThrow("one durable");
});
