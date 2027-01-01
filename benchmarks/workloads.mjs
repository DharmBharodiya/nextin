// Shared by offline tests and k6. No credentials, network calls or Node imports.
export const profiles = {
  smoke: { actors: 3, freshJoins: 3, deadlineSeconds: 40,
    executor: { executor: "shared-iterations", vus: 1, iterations: 3, maxDuration: "30s", gracefulStop: "10s" } },
  sequential: { actors: 100, freshJoins: 100, deadlineSeconds: 190,
    executor: { executor: "shared-iterations", vus: 1, iterations: 100, maxDuration: "3m", gracefulStop: "10s" } },
  sustained: { actors: 1000, freshJoins: 1000, deadlineSeconds: 70,
    executor: { executor: "constant-arrival-rate", rate: 1000, timeUnit: "1m", duration: "1m", preAllocatedVUs: 50, maxVUs: 100, gracefulStop: "10s" } },
  burst: { actors: 100, freshJoins: 100, deadlineSeconds: 70,
    executor: { executor: "per-vu-iterations", vus: 100, iterations: 1, maxDuration: "1m", gracefulStop: "10s" } },
  admission: { actors: 1000, freshJoins: 0, deadlineSeconds: 130,
    executor: { executor: "per-vu-iterations", vus: 10, iterations: 10, maxDuration: "2m", gracefulStop: "10s" } },
  claims: { actors: 1, freshJoins: 0, deadlineSeconds: 70,
    executor: { executor: "per-vu-iterations", vus: 20, iterations: 5, maxDuration: "1m", gracefulStop: "10s" } },
  polling: { actors: 100, freshJoins: 0, deadlineSeconds: 100,
    executor: { executor: "per-vu-iterations", vus: 100, iterations: 6, maxDuration: "90s", gracefulStop: "10s" } },
};

export function workload(name) {
  if (!Object.hasOwn(profiles, name)) throw new Error("Choose a known bounded benchmark scenario.");
  return profiles[name];
}

// Compare proof fields, independent of object property enumeration order.
export function claimProofPayload(claim) {
  return JSON.stringify([claim.id, claim.offerId, claim.referenceCode, claim.confirmedAt]);
}

export function executionStart(value, profile, now = Date.now()) {
  const start = Number(value);
  if (!Number.isSafeInteger(start) || start <= 0 || start > now || now - start > (profile.deadlineSeconds + 30) * 1000)
    throw new Error("A recent runner-assigned execution start is required.");
  return start;
}

const uuid = value => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export function validateVerifiedActors(profile, owner, actors, now = Date.now()) {
  if (!Array.isArray(actors) || actors.length !== profile.actors || !owner)
    throw new Error("Fixture must contain the exact verified actor budget.");
  const identities = new Set();
  for (const actor of [owner, ...actors]) {
    if (!uuid(actor?.id) || identities.has(actor.id) ||
        !Number.isFinite(actor.expiresAt) || actor.expiresAt * 1000 < now + (profile.deadlineSeconds + 120) * 1000 ||
        !Array.isArray(actor.cookies) || actor.cookies.length === 0 || actor.cookies.length > 8 ||
        actor.cookies.some(cookie => !/^sb-[a-z0-9]{16,40}-auth-token(?:\.\d+)?$/.test(cookie.name) ||
          typeof cookie.value !== "string" || !cookie.value || /[\r\n;]/.test(cookie.value)))
      throw new Error("Fixture needs distinct, valid SSR sessions lasting beyond the workload.");
    identities.add(actor.id);
  }
}
export function validateWorkloadFixture(fixture, name, approvedTarget, now = Date.now()) {
  const profile = workload(name);
  if (fixture?.version !== 1 || !/^nextin-bench-[a-z0-9-]{8,64}$/.test(fixture.runId) ||
      !/^[a-f0-9]{64}$/.test(fixture.targetFingerprint) || fixture.targetFingerprint !== approvedTarget ||
      fixture.appOrigin !== "http://localhost:3200" || fixture.scenario !== name ||
      !/^[a-f0-9]{40}$/.test(fixture.appCommit)) throw new Error("Fixture does not match the explicitly approved isolated target/scenario.");
  if (!uuid(fixture.drop?.id) || !new RegExp(`^${fixture.runId}-[a-z0-9-]+$`).test(fixture.drop?.slug))
    throw new Error("Fixture launch must belong to this benchmark run.");
  validateVerifiedActors(profile, fixture.owner, fixture.actors, now);
  if (name === "claims" && !uuid(fixture.drop.offerId)) throw new Error("Claim workload requires a real recipient offer.");
  return profile;
}
