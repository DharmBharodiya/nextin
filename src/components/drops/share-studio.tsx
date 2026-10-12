"use client";
import { useId, useState } from "react";
import Image from "next/image";
import { Button, ButtonLink } from "@/components/ui/button";
import { CopyLink } from "@/components/drops/launch-controls";
import { themes, type Launch } from "@/lib/drops";

export function ShareStudio({
  drop,
  publicURL,
}: {
  drop: Launch;
  publicURL: string;
}) {
  const [revision, setRevision] = useState(0);
  const [theme, setTheme] = useState(drop.visualTheme);
  const themeID = useId();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const source = `/api/drops/${drop.id}/share?theme=${theme}&revision=${revision}`;
  return (
    <section className="share-studio" aria-label="Share card">
      <div className="field share-theme">
        <label htmlFor={themeID}>Card theme</label>
        <select
          id={themeID}
          value={theme}
          onChange={(event) => {
            setState("loading");
            setTheme(event.target.value as Launch["visualTheme"]);
          }}
        >
          {themes.map((value) => (
            <option key={value} value={value}>
              {value[0].toUpperCase() + value.slice(1)}
            </option>
          ))}
        </select>
      </div>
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
            : `1200 × 630 PNG · ${theme[0].toUpperCase() + theme.slice(1)}`}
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
          download={`nextin-${drop.slug}-${theme}.png`}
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
      <p className="field-help">
        Try any theme for your download. The public social preview uses the
        visual theme saved in your launch settings.
      </p>
    </section>
  );
}
