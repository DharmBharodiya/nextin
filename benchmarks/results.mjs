const number = value => typeof value === "number" && Number.isFinite(value) ? value : null;
export function measuredMetrics(summary) {
  const metric = (name, key) => number(summary?.metrics?.[name]?.values?.[key]);
  return {
    requests: metric("http_reqs", "count"), requestsPerSecond: metric("http_reqs", "rate"),
    p50ms: metric("http_req_duration", "med"), p95ms: metric("http_req_duration", "p(95)"), p99ms: metric("http_req_duration", "p(99)"),
    httpErrorRate: metric("http_req_failed", "rate"), applicationErrorRate: metric("application_errors", "rate"),
    newJoins: metric("new_joins", "count"), duplicateJoins: metric("duplicate_joins", "count"),
    createdClaims: metric("created_claims", "count"), retriedClaims: metric("retried_claims", "count"),
    claimProofSamples: metric("claim_proofs", "count"),
    droppedIterations: metric("dropped_iterations", "count"),
    durationSeconds: number(summary?.state?.testRunDurationMs) === null ? null : summary.state.testRunDurationMs / 1000,
  };
}
export function verifyScenarioResult(name, profile, before, after, metrics, proofHashes) {
  const expectedRequests = profile.freshJoins || (name === "polling" ? 600 : 100);
  if (metrics.requests !== expectedRequests || metrics.requestsPerSecond === null || metrics.p50ms === null || metrics.p95ms === null || metrics.p99ms === null || metrics.httpErrorRate !== 0 || metrics.applicationErrorRate !== 0)
    throw new Error("Missing measurements or nonzero request/application errors; retain the failed run.");
  if (profile.freshJoins && (metrics.newJoins !== profile.freshJoins || metrics.duplicateJoins !== 0 || after.entries - before.entries !== profile.freshJoins))
    throw new Error("Fresh join throughput does not match persisted new membership.");
  if (name === "sustained" && metrics.droppedIterations !== 0) throw new Error("Requested sustained arrival rate was not verified.");
  if (name === "admission" && (after.offers - before.offers !== profile.actors || after.active !== profile.actors))
    throw new Error("Admission throughput does not match the persisted offer budget.");
  if (name === "claims" && (after.claims - before.claims !== 1 || metrics.createdClaims !== 1 || metrics.retriedClaims !== 99 || metrics.claimProofSamples !== 100 || proofHashes.size !== 1))
    throw new Error("Claim retries did not produce one durable, identical proof.");
  if (name === "polling" && (metrics.requests !== 600 || before.entries !== after.entries || before.claims !== after.claims || before.active !== after.active))
    throw new Error("Polling did not preserve the prepared cohort.");
}
