"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button, ButtonLink } from "@/components/ui/button";
import { queueSnapshotSchema, confirmedClaimSchema, type QueueSnapshot } from "@/lib/queue";
import { formatLaunchDate } from "@/lib/drops";
import { AdmissionPanel } from "./admission-panel";

function subscribeNetwork(update: () => void) {
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  return () => {
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
  };
}
const networkSnapshot = () => navigator.onLine;
const serverNetworkSnapshot = () => true;

export function WaitingRoom({ initial }: { initial: QueueSnapshot }) {
  const [queue, setQueue] = useState(initial);
  const [operation, setOperation] = useState<"GET" | "POST" | "CLAIM" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const online = useSyncExternalStore(subscribeNetwork, networkSnapshot, serverNetworkSnapshot);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const queueRef = useRef(initial);
  const refreshAfterMutation = useRef(false);
  const slug = initial.drop.slug;

  useEffect(() => { queueRef.current = queue; }, [queue]);
  const requestQueue = useCallback(async (method: "GET" | "POST" | "CLAIM" = "GET") => {
    if (inFlight.current || !navigator.onLine) return;
    const offer = queueRef.current.admission?.offer;
    const claiming = method === "CLAIM";
    if (claiming && offer?.status !== "active") return;
    inFlight.current = true;
    const abort = new AbortController();
    controller.current = abort;
    const timeout = window.setTimeout(() => abort.abort(), 8000);
    setOperation(method);
    try {
      const response = await fetch(claiming ? `/api/offers/${offer!.id}/claim` : `/api/queue/${slug}`, {
        method: method === "GET" ? "GET" : "POST", cache: "no-store", credentials: "same-origin", signal: abort.signal,
        ...(method !== "GET" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {}),
      });
      if (!mounted.current) return;
      if (abort.signal.aborted) throw new Error("Request aborted");
      if (response.status === 401) {
        setAuthRequired(true);
        setError("Sign in again with a verified email to view your place.");
        return;
      }
      if (response.status === 404) {
        if (claiming) {
          setError("This offer is no longer available. Refresh to check your saved status.");
          refreshAfterMutation.current = true;
          return;
        }
        setUnavailable(true);
        setError("This launch is no longer available.");
        return;
      }
      if (!response.ok) {
        if (method !== "GET" && ([409, 410].includes(response.status) || response.status >= 500))
          refreshAfterMutation.current = true;
        setError(response.status === 410 ? "This offer has expired. Checking your saved status."
          : response.status === 409
          ? "This launch is not accepting new entries. Refresh to check its status."
          : "We couldn’t confirm this update. Retry to check your saved place.");
        return;
      }
      const body = await response.json();
      if (claiming) {
        const parsed = confirmedClaimSchema.safeParse(body.claim);
        if (!parsed.success || parsed.data.offerId !== offer!.id) throw new Error("Invalid confirmation response");
        if (!mounted.current) return;
        if (abort.signal.aborted) throw new Error("Request aborted");
        setQueue(previous => {
          if (!previous.entry || !previous.admission || previous.admission.offer?.id !== parsed.data.offerId) return previous;
          return { ...previous, entry: { ...previous.entry, status: "confirmed" },
            admission: { ...previous.admission, claim: parsed.data,
              offer: { ...previous.admission.offer, status: "claimed" } } };
        });
        setError(null);
        refreshAfterMutation.current = true;
        return;
      }
      const parsed = queueSnapshotSchema.safeParse(body.queue);
      if (!parsed.success || parsed.data.drop.slug !== slug)
        throw new Error("Invalid queue response");
      if (!mounted.current) return;
      if (abort.signal.aborted) throw new Error("Request aborted");
      setQueue(parsed.data);
      setError(null);
      setAuthRequired(false);
      setUnavailable(false);
    } catch {
      if (mounted.current) {
        setError(method === "GET" ? "Updates are unavailable. Your last saved place is shown. Retry when connected."
          : "We couldn’t confirm that request. Checking your saved status.");
        // A lost response does not prove a mutation rolled back. Read persisted
        // state once rather than silently submitting another join or claim.
        if (method !== "GET") refreshAfterMutation.current = true;
      }
    } finally {
      window.clearTimeout(timeout);
      inFlight.current = false;
      if (mounted.current) setOperation(null);
    }
  }, [slug]);

  useEffect(() => {
    if (operation !== null || !refreshAfterMutation.current) return;
    refreshAfterMutation.current = false;
    const refresh = window.setTimeout(() => void requestQueue(), 0);
    return () => window.clearTimeout(refresh);
  }, [operation, requestQueue]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!online) { controller.current?.abort(); return; }
    const refresh = () => {
      if (document.visibilityState === "visible") void requestQueue();
    };
    // Recheck on arrival/reconnection/focus and every 10 seconds while visible.
    // A shared in-flight guard prevents overlapping polls and joining races.
    const initialCheck = window.setTimeout(refresh, 0);
    const poll = window.setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(initialCheck);
      window.clearInterval(poll);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [online, requestQueue]);

  const entry = authRequired || unavailable ? null : queue.entry;
  const admission = authRequired || unavailable ? undefined : queue.admission;
  const inactive = queue.drop.status === "paused" || queue.drop.status === "ended";
  return (
    <div className={`public-launch public-launch--${queue.drop.visualTheme}`} data-theme={queue.drop.visualTheme === "poster" ? "dark" : "light"}>
      <header className="app-header container">
        <Link href="/" className="wordmark" aria-label="Nextin home">nextin<span aria-hidden="true">↗</span></Link>
        <Link href={`/d/${slug}`} className="text-link">Back to launch</Link>
      </header>
      <main id="main-content" className="waiting-room container" aria-busy={operation === "POST" || operation === "CLAIM"}>
        <p className="eyebrow">{queue.drop.status} / {queue.drop.title}</p>
        <h1 className="heading waiting-heading">{admission?.claim ? <>You’re in.<br /><em>Keep your reference.</em></> : <>Your place,<br /><em>kept for you.</em></>}</h1>
        {!online && <p className="form-message" role="status">You’re offline. Your saved place stays with your account. Updates resume when you reconnect.</p>}
        {error && online && <p className="form-message" role="alert">{error}</p>}
        {admission && <AdmissionPanel admission={admission} busy={operation !== null} claiming={operation === "CLAIM"} online={online} onClaim={() => void requestQueue("CLAIM")} />}
        {authRequired ? (
          <div className="waiting-actions"><ButtonLink href={`/login?next=${encodeURIComponent(`/d/${slug}/status`)}`}>Sign in again</ButtonLink></div>
        ) : unavailable ? (
          <div className="waiting-actions"><ButtonLink href={`/d/${slug}`}>Back to launch</ButtonLink></div>
        ) : entry ? (
          <section className="waiting-position" aria-label="Your saved queue entry">
            <p className="eyebrow">Assigned queue number</p>
            <p className="queue-number" data-testid="queue-number" aria-live="polite">#{entry.entryNumber.toLocaleString("en")}</p>
            <div className="waiting-facts">
              <div><span className="eyebrow">Your status</span><p>{entry.status === "waiting" ? "Waiting" : entry.status === "offered" ? "Offer available" : entry.status === "confirmed" ? "Confirmed" : "Offer expired"}</p></div>
              <div><span className="eyebrow">Waiting ahead</span><p>{queue.waitingAhead!.toLocaleString("en")}</p></div>
              <div><span className="eyebrow">Joined</span><time dateTime={entry.joinedAt}>{formatLaunchDate(entry.joinedAt)}</time></div>
            </div>
            <p className="waiting-copy">Your number is saved. You can close this page and return with the same verified account. Joining does not guarantee an invitation.</p>
          </section>
        ) : (
          <section className="waiting-empty" aria-label="Join this launch">
            <p className="waiting-copy">{admission?.soldOut ? "No new invitations remain. This launch is sold out." : queue.canJoin ? "One verified account. One place in line. Join when you’re ready." : inactive ? `This launch is ${queue.drop.status}. New entries are closed.` : "The queue opens at the launch time. You haven’t joined yet."}</p>
            <Button onClick={() => void requestQueue("POST")} disabled={!queue.canJoin || !online || operation !== null}>
              {operation === "POST" ? "Saving your place…" : "Join the queue"}
            </Button>
          </section>
        )}
        {inactive && entry && <p className="waiting-copy">This launch is {queue.drop.status}. Your existing queue number is retained.</p>}
        <div className="waiting-footer">
          <p className="field-help">Admission follows saved FIFO order. Offers are time-limited; confirmation is saved only after a successful claim.</p>
          <Button variant="outline" onClick={() => void requestQueue()} disabled={!online || operation !== null}>
            {operation === "GET" ? "Checking status…" : error ? "Retry status" : "Refresh status"}
          </Button>
        </div>
        <div className="public-details waiting-launch-details">
          <div><p className="eyebrow">Launch date</p><time dateTime={queue.drop.startsAt}>{formatLaunchDate(queue.drop.startsAt)}</time></div>
          <div><p className="eyebrow">Invitation capacity</p><p>{queue.drop.capacity.toLocaleString("en")} {queue.drop.capacity === 1 ? "invitation" : "invitations"} planned</p></div>
        </div>
      </main>
    </div>
  );
}
