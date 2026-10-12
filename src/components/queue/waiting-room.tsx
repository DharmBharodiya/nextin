"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button, ButtonLink } from "@/components/ui/button";
import { queueSnapshotSchema, type QueueSnapshot } from "@/lib/queue";
import { formatLaunchDate } from "@/lib/drops";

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
  const [operation, setOperation] = useState<"GET" | "POST" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const online = useSyncExternalStore(subscribeNetwork, networkSnapshot, serverNetworkSnapshot);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const slug = initial.drop.slug;

  const requestQueue = useCallback(async (method: "GET" | "POST" = "GET") => {
    if (inFlight.current || !navigator.onLine) return;
    inFlight.current = true;
    const abort = new AbortController();
    controller.current = abort;
    const timeout = window.setTimeout(() => abort.abort(), 8000);
    setOperation(method);
    try {
      const response = await fetch(`/api/queue/${slug}`, {
        method, cache: "no-store", credentials: "same-origin", signal: abort.signal,
        ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {}),
      });
      if (!mounted.current || abort.signal.aborted) return;
      if (response.status === 401) {
        setAuthRequired(true);
        setError("Sign in again with a verified email to view your place.");
        return;
      }
      if (response.status === 404) {
        setUnavailable(true);
        setError("This launch is no longer available.");
        return;
      }
      if (!response.ok) {
        setError(response.status === 409
          ? "This launch is not accepting new entries. Refresh to check its status."
          : "We couldn’t confirm this update. Retry to check your saved place.");
        return;
      }
      const body = await response.json();
      const parsed = queueSnapshotSchema.safeParse(body.queue);
      if (!parsed.success || parsed.data.drop.slug !== slug)
        throw new Error("Invalid queue response");
      if (!mounted.current || abort.signal.aborted) return;
      setQueue(parsed.data);
      setError(null);
      setAuthRequired(false);
      setUnavailable(false);
    } catch {
      if (mounted.current)
        setError("Updates are unavailable. Your last saved place is shown. Retry when connected.");
    } finally {
      window.clearTimeout(timeout);
      inFlight.current = false;
      if (mounted.current) setOperation(null);
    }
  }, [slug]);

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
  const inactive = queue.drop.status === "paused" || queue.drop.status === "ended";
  return (
    <div className={`public-launch public-launch--${queue.drop.visualTheme}`} data-theme={queue.drop.visualTheme === "poster" ? "dark" : "light"}>
      <header className="app-header container">
        <Link href="/" className="wordmark" aria-label="Nextin home">nextin<span aria-hidden="true">↗</span></Link>
        <Link href={`/d/${slug}`} className="text-link">Back to launch</Link>
      </header>
      <main id="main-content" className="waiting-room container" aria-busy={operation !== null}>
        <p className="eyebrow">{queue.drop.status} / {queue.drop.title}</p>
        <h1 className="heading waiting-heading">Your place,<br /><em>kept for you.</em></h1>
        {!online && <p className="form-message" role="status">You’re offline. Your saved place stays with your account. Updates resume when you reconnect.</p>}
        {error && online && <p className="form-message" role="alert">{error}</p>}
        {authRequired ? (
          <div className="waiting-actions"><ButtonLink href={`/login?next=${encodeURIComponent(`/d/${slug}/status`)}`}>Sign in again</ButtonLink></div>
        ) : unavailable ? (
          <div className="waiting-actions"><ButtonLink href={`/d/${slug}`}>Back to launch</ButtonLink></div>
        ) : entry ? (
          <section className="waiting-position" aria-label="Your saved queue entry">
            <p className="eyebrow">Assigned queue number</p>
            <p className="queue-number" data-testid="queue-number" aria-live="polite">#{entry.entryNumber.toLocaleString("en")}</p>
            <div className="waiting-facts">
              <div><span className="eyebrow">Your status</span><p>Waiting</p></div>
              <div><span className="eyebrow">Waiting ahead</span><p>{queue.waitingAhead!.toLocaleString("en")}</p></div>
              <div><span className="eyebrow">Joined</span><time dateTime={entry.joinedAt}>{formatLaunchDate(entry.joinedAt)}</time></div>
            </div>
            <p className="waiting-copy">Your number is saved. You can close this page and return with the same verified account. Joining does not guarantee an invitation.</p>
          </section>
        ) : (
          <section className="waiting-empty" aria-label="Join this launch">
            <p className="waiting-copy">{queue.canJoin ? "One verified account. One place in line. Join when you’re ready." : inactive ? `This launch is ${queue.drop.status}. New entries are closed.` : "The queue opens at the launch time. You haven’t joined yet."}</p>
            <Button onClick={() => void requestQueue("POST")} disabled={!queue.canJoin || !online || operation !== null}>
              {operation === "POST" ? "Saving your place…" : "Join the queue"}
            </Button>
          </section>
        )}
        {inactive && entry && <p className="waiting-copy">This launch is {queue.drop.status}. Your existing queue number is retained.</p>}
        <div className="waiting-footer">
          <p className="field-help">Invitation offers are not available yet. No invitations are being allocated.</p>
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
