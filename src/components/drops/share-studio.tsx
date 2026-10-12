"use client";
import { useState } from "react";
import Image from "next/image";
import { Button, ButtonLink } from "@/components/ui/button";
import { CopyLink } from "@/components/drops/launch-controls";
import type { Launch } from "@/lib/drops";

export function ShareStudio({
  drop,
  publicURL,
}: {
  drop: Launch;
  publicURL: string;
}) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const source = `/api/drops/${drop.id}/share?revision=${revision}`;
  return (
    <section className="share-studio" aria-label="Share card">
      <div className="share-preview" aria-busy={state === "loading"}>
        <Image
          key={source}
          src={source}
          alt={`Share card for ${drop.title}`}
          width={1200}
          height={630}
          unoptimized
          onLoad={() => setState("ready")}
          onError={() => setState("error")}
        />
      </div>
      <div role="status" className="field-help">
        {state === "loading"
          ? "Rendering your card…"
          : state === "error"
            ? "We couldn’t render the card. Please retry."
            : "1200 × 630 PNG · Editorial"}
      </div>
      {state === "error" && (
        <Button
          variant="outline"
          onClick={() => {
            setState("loading");
            setRevision(revision + 1);
          }}
        >
          Retry preview
        </Button>
      )}
      <div className="control-actions">
        <ButtonLink
          href={`${source}&download=1`}
          download={`nextin-${drop.slug}.png`}
          prefetch={false}
        >
          Download PNG
        </ButtonLink>
        <CopyLink url={publicURL} disabled={drop.status === "draft"} />
        <ButtonLink variant="outline" href={`/dashboard/drops/${drop.id}`}>
          Back to launch
        </ButtonLink>
      </div>
      <p className="field-help">
        {drop.status === "draft"
          ? "This draft preview is private. Publish your launch before sharing its public link."
          : "Your public launch link includes this branded preview for social sharing."}
      </p>
    </section>
  );
}
