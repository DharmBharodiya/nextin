"use client";
import { useEffect, useState } from "react";
export function OfferCountdown({ expiresAt, serverNow }: { expiresAt: string; serverNow: string }) {
  const initial = Math.max(0, new Date(expiresAt).getTime() - new Date(serverNow).getTime());
  const [remaining, setRemaining] = useState(initial);
  useEffect(() => {
    const started = performance.now();
    const update = () => setRemaining(Math.max(0, initial - (performance.now() - started)));
    const first = window.setTimeout(update, 0);
    const timer = window.setInterval(update, 1000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [initial]);
  const seconds = Math.ceil(remaining / 1000);
  return <p className="offer-countdown"><span className="eyebrow">Claim window</span>
    <span className="offer-clock" data-testid="offer-countdown">{seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Checking deadline…"}</span>
    <span className="field-help">The server verifies the deadline when you claim.</span>
  </p>;
}
