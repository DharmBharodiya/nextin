"use client";
import { useEffect, useState } from "react";
import { countdownParts } from "@/lib/countdown";
export function Countdown({
  startsAt,
  asOf,
}: {
  startsAt: string;
  asOf: number;
}) {
  const [now, setNow] = useState(asOf);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const parts = countdownParts(startsAt, now);
  if (!parts.total)
    return <p className="countdown-arrived">Launch time has arrived.</p>;
  return (
    <div
      className="countdown"
      role="timer"
      aria-label="Time until launch"
      aria-live="off"
    >
      {(["days", "hours", "minutes", "seconds"] as const).map((unit) => (
        <div key={unit}>
          <span>{String(parts[unit]).padStart(2, "0")}</span>
          <small>{unit}</small>
        </div>
      ))}
    </div>
  );
}
