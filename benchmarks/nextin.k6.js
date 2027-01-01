/* global __ENV, open */
import http from "k6/http";
import exec from "k6/execution";
import crypto from "k6/crypto";
import { SharedArray } from "k6/data";
import { check, sleep } from "k6";
import { Counter, Rate } from "k6/metrics";
import { workload, validateWorkloadFixture, claimProofPayload, executionStart } from "./workloads.mjs";

const inspectOnly = __ENV.NEXTIN_BENCHMARK_INSPECT === "1";
const name = __ENV.NEXTIN_BENCHMARK_SCENARIO;
const profile = workload(name);
// Inspection may read options without a target/session file; executing in that mode aborts.
const fixture = inspectOnly ? null : JSON.parse(open(__ENV.NEXTIN_BENCHMARK_FIXTURE));
if (!inspectOnly) validateWorkloadFixture(fixture, name, __ENV.NEXTIN_BENCHMARK_APPROVED_TARGET,
  executionStart(__ENV.NEXTIN_BENCHMARK_STARTED_AT, profile));
const actors = new SharedArray("verified benchmark visitors", () => inspectOnly ? [] : JSON.parse(open(__ENV.NEXTIN_BENCHMARK_FIXTURE)).actors);
if (fixture) delete fixture.actors;

const newJoins = new Counter("new_joins");
const duplicateJoins = new Counter("duplicate_joins");
const createdClaims = new Counter("created_claims");
const retriedClaims = new Counter("retried_claims");
const claimProofs = new Counter("claim_proofs");
const applicationErrors = new Rate("application_errors");

export const options = {
  scenarios: { [name]: { ...profile.executor, exec: "exercise" } },
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  systemTags: ["status", "method", "name", "scenario", "expected_response"],
  maxRedirects: 0, insecureSkipTLSVerify: false,
  thresholds: {
    checks: ["rate==1"],
    application_errors: [{ threshold: "rate==0", abortOnFail: true, delayAbortEval: "5s" }],
    http_req_failed: [{ threshold: "rate<0.05", abortOnFail: true, delayAbortEval: "10s" }],
    ...(profile.freshJoins ? { new_joins: [`count==${profile.freshJoins}`], duplicate_joins: ["count==0"] } : {}),
    ...(name === "sustained" ? { dropped_iterations: ["count==0"] } : {}),
    ...(name === "claims" ? { created_claims: ["count==1"], retried_claims: ["count==99"] } : {}),
  },
};

function guardExecution() {
  if (inspectOnly || !fixture || __ENV.NEXTIN_BENCHMARK_APPROVED_TARGET !== fixture.targetFingerprint)
    exec.test.abort("Load requires an approved isolated target and verified real fixtures.");
}
export function setup() { guardExecution(); }

function request(actor, method, path, operation) {
  const jar = http.cookieJar();
  jar.clear(fixture.appOrigin);
  for (const cookie of actor.cookies) jar.set(fixture.appOrigin, cookie.name, cookie.value, { path: "/", http_only: true });
  return http.request(method, `${fixture.appOrigin}${path}`, method === "POST" ? "{}" : null, {
    headers: { Origin: fixture.appOrigin, "Content-Type": "application/json" },
    tags: { name: operation }, timeout: "10s", redirects: 0, responseType: "text",
  });
}
function bodyOf(response) {
  try { return response.json(); } catch { return null; }
}

let sequentialNumber = 0;
export function exercise() {
  guardExecution();
  const index = exec.scenario.iterationInTest;
  let response, valid;
  if (profile.freshJoins) {
    const actor = actors[index];
    if (!actor) exec.test.abort("Fresh visitor budget exhausted; refusing duplicate joins.");
    response = request(actor, "POST", `/api/queue/${fixture.drop.slug}`, "queue_join");
    const body = bodyOf(response);
    newJoins.add(response.status === 201 ? 1 : 0);
    duplicateJoins.add(response.status === 200 ? 1 : 0);
    valid = response.status === 201 && body?.created === true && body?.queue?.drop?.slug === fixture.drop.slug &&
      Number.isInteger(body?.queue?.entry?.entryNumber) && body.queue.entry.entryNumber > 0;
    if (["sequential", "smoke"].includes(name) && valid) {
      valid = body.queue.entry.entryNumber === sequentialNumber + 1;
      sequentialNumber = body.queue.entry.entryNumber;
    }
  } else if (name === "admission") {
    response = request(fixture.owner, "POST", `/api/drops/${fixture.drop.id}/publish`, "admission_publish");
    valid = response.status === 200 && bodyOf(response)?.drop?.id === fixture.drop.id;
  } else if (name === "claims") {
    response = request(actors[0], "POST", `/api/offers/${fixture.drop.offerId}/claim`, "claim_retry");
    const body = bodyOf(response);
    createdClaims.add(response.status === 201 ? 1 : 0);
    retriedClaims.add(response.status === 200 ? 1 : 0);
    valid = [200, 201].includes(response.status) && body?.created === (response.status === 201) &&
      body?.claim?.offerId === fixture.drop.offerId && typeof body?.claim?.referenceCode === "string" &&
      typeof body?.claim?.id === "string" && Number.isFinite(Date.parse(body?.claim?.confirmedAt));
    if (valid) claimProofs.add(1, { proof_hash: crypto.sha256(claimProofPayload(body.claim), "hex") });
  } else {
    const actor = actors[exec.vu.idInTest - 1];
    response = request(actor, "GET", `/api/queue/${fixture.drop.slug}`, "queue_poll");
    const queue = bodyOf(response)?.queue;
    valid = response.status === 200 && queue?.drop?.slug === fixture.drop.slug && queue?.entry?.id === actor.entryId &&
      Number.isFinite(Date.parse(queue?.admission?.serverNow));
  }
  applicationErrors.add(!valid);
  check(valid, { "expected authenticated response and persisted identity": value => value === true });
  if ([401, 403].includes(response.status)) exec.test.abort("Authentication/authorization failed; stop and repair the fixture.");
  if (name === "polling") sleep(10);
}

export function handleSummary(data) {
  const artifact = { scenario: name, appCommit: fixture?.appCommit, targetFingerprint: fixture?.targetFingerprint,
    workload: profile, summary: data };
  return {
    [__ENV.NEXTIN_BENCHMARK_SUMMARY || ".benchmarks/summary.json"]: JSON.stringify(artifact, null, 2),
    stdout: "Raw measured k6 summary saved. Verify database invariants and dropped iterations before reporting results.\n",
  };
}
