"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import type { Launch } from "@/lib/drops";
export function CopyLink({
  url,
  disabled = false,
}: {
  url: string;
  disabled?: boolean;
}) {
  const [notice, setNotice] = useState("");
  return (
    <div className="copy-link">
      <Button
        variant="outline"
        disabled={disabled}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setNotice("Public link copied.");
          } catch {
            setNotice("Copy this URL manually:");
          }
        }}
      >
        Copy public link
      </Button>
      <span role="status" className="field-help">
        {notice}
        {notice === "Copy this URL manually:" && (
          <input
            aria-label="Public launch URL"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
        )}
      </span>
    </div>
  );
}
export function LaunchControls({
  drop,
  publicURL,
}: {
  drop: Launch;
  publicURL: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function transition(action: "publish" | "pause" | "close") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/drops/${drop.id}/${action}`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Please try again.");
      else router.refresh();
    } catch {
      setError("We couldn’t update the launch. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="launch-controls" aria-label="Launch publication">
      <div className="control-actions">
        {drop.status === "draft" && (
          <Button disabled={busy} onClick={() => transition("publish")}>
            {busy ? "Publishing…" : "Publish launch"}
          </Button>
        )}
        {drop.status === "paused" && (
          <Button disabled={busy} onClick={() => transition("publish")}>
            Resume launch
          </Button>
        )}
        {["scheduled", "live"].includes(drop.status) && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => transition("pause")}
          >
            Pause launch
          </Button>
        )}
        {drop.status !== "draft" && (
          <>
            <ButtonLink variant="outline" href={`/d/${drop.slug}`}>
              View public page
            </ButtonLink>
            <CopyLink url={publicURL} />
          </>
        )}
        {drop.status !== "draft" && drop.status !== "ended" && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => transition("close")}
          >
            End launch
          </Button>
        )}
        <ButtonLink
          variant="outline"
          href={`/dashboard/drops/${drop.id}/share`}
        >
          Share-card studio
        </ButtonLink>
      </div>
      {error && (
        <p className="form-message" role="alert">
          {error}
        </p>
      )}
      {drop.status === "draft" && (
        <p className="field-help">
          Publishing makes your launch page visible to everyone. Visitors can
          join with a verified email once the launch starts.
        </p>
      )}
    </section>
  );
}
