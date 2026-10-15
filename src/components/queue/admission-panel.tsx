"use client";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/typography";
import type { AdmissionSnapshot } from "@/lib/queue";
import { formatLaunchDate } from "@/lib/drops";
import { OfferCountdown } from "./offer-countdown";
export function AdmissionPanel({ admission, busy, claiming, online, onClaim }: {
  admission: AdmissionSnapshot; busy: boolean; claiming: boolean; online: boolean; onClaim: () => void;
}) {
  const { offer, claim, soldOut } = admission;
  if (claim) return <section className="waiting-admission" aria-labelledby="claim-heading">
    <Heading as="h2" variant="item" id="claim-heading">Invitation confirmed.</Heading>
    <p className="waiting-copy">Your confirmation is saved to this verified account. Keep this reference for your records.</p>
    <p className="eyebrow">Confirmation reference</p>
    <p className="claim-reference" data-testid="claim-reference">{claim.referenceCode}</p>
    <time dateTime={claim.confirmedAt} className="field-help">Confirmed {formatLaunchDate(claim.confirmedAt)}</time>
    {soldOut && <p className="field-help">This launch is sold out. Your confirmation remains saved.</p>}
  </section>;
  if (offer?.status === "active") return <section className="waiting-admission" aria-labelledby="offer-heading">
    <Heading as="h2" variant="item" id="offer-heading">An invitation is ready.</Heading>
    <OfferCountdown expiresAt={offer.expiresAt} serverNow={admission.serverNow} />
    <Button disabled={busy || !online} onClick={onClaim}>{claiming ? "Confirming your invitation…" : "Claim invitation"}</Button>
    <p className="field-help">Confirm within the offer window. Your invitation is saved only after a successful claim.</p>
  </section>;
  if (offer?.status === "expired") return <section className="waiting-admission" aria-labelledby="expired-heading">
    <Heading as="h2" variant="item" id="expired-heading">Your offer expired.</Heading>
    <p className="waiting-copy">The claim window has closed. Your queue number and history remain saved; released capacity goes to the next waiting visitor.</p>
  </section>;
  if (soldOut) return <section className="waiting-admission" aria-labelledby="sold-out-heading">
    <Heading as="h2" variant="item" id="sold-out-heading">This launch is sold out.</Heading>
    <p className="waiting-copy">All invitations have been confirmed. Saved queue numbers remain available for your records.</p>
  </section>;
  return null;
}
