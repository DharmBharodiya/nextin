import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/auth/identity";
import { getOwnDropWithQueue, LaunchError } from "@/server/drops/service";
import { getAppOrigin } from "@/server/config";
import { LaunchForm } from "@/components/drops/launch-form";
import { LaunchControls } from "@/components/drops/launch-controls";
import { Eyebrow, Heading } from "@/components/ui/typography";
import { RefreshQueueCounts } from "@/components/queue/refresh-counts";
export default function DropPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main id="launch-management-loading" className="workspace container">
          <Heading as="h1" variant="section">Your launch</Heading>
          <p role="status">Loading launch…</p>
        </main>
      }
    >
      <Management params={params} />
    </Suspense>
  );
}
async function Management({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireOrganizer(`/dashboard/drops/${id}`);
  let drop;
  try {
    drop = await getOwnDropWithQueue(id);
  } catch (error) {
    if (error instanceof LaunchError && error.status === 404) notFound();
    throw new Error("Your launch is temporarily unavailable.");
  }
  return (
    <main id="main-content" className="workspace container">
      <div className="workspace-intro">
        <Eyebrow>{drop.status} / Launch settings</Eyebrow>
        <Heading as="h1">{drop.title}</Heading>
      </div>
      <LaunchControls
        drop={drop}
        publicURL={new URL(`/d/${drop.slug}`, getAppOrigin()).toString()}
      />
      <section className="organizer-queue" aria-labelledby="queue-heading">
        <div className="queue-summary-heading">
          <Heading as="h2" variant="item" id="queue-heading">People in line.</Heading>
          <RefreshQueueCounts />
        </div>
        <dl className="queue-summary-facts">
          <div><dt className="eyebrow">Total joined</dt><dd data-testid="organizer-queue-total">{drop.queue.total.toLocaleString("en")}</dd></div>
          <div><dt className="eyebrow">Currently waiting</dt><dd data-testid="organizer-queue-waiting">{drop.queue.waiting.toLocaleString("en")}</dd></div>
          <div><dt className="eyebrow">Active offers</dt><dd data-testid="organizer-active-offers">{drop.queue.activeOffers.toLocaleString("en")}</dd></div>
          <div><dt className="eyebrow">Confirmed claims</dt><dd data-testid="organizer-confirmed-claims">{drop.queue.confirmedClaims.toLocaleString("en")}</dd></div>
          <div><dt className="eyebrow">Expired offers</dt><dd data-testid="organizer-expired-offers">{drop.queue.expiredOffers.toLocaleString("en")}</dd></div>
          <div><dt className="eyebrow">Available capacity</dt><dd data-testid="organizer-available-capacity">{drop.queue.availableCapacity.toLocaleString("en")}</dd></div>
        </dl>
        <p className="field-help">{drop.canJoin ? "Accepting entries" : drop.status === "scheduled" ? "Opens at launch time" : drop.status === "draft" ? "Private draft" : "New entries closed"}. Available capacity excludes valid offers and confirmed claims; processing assigns it in queue order.</p>
      </section>
      <LaunchForm initial={drop} />
      <p className="workspace-note">
        Offers reserve an invitation until their deadline. Visitors must claim in time; confirmed invitations remain saved.
      </p>
    </main>
  );
}
