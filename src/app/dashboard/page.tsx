import { Suspense } from "react";
import Link from "next/link";
import { requireOrganizer } from "@/lib/auth/identity";
import { listOwnDropsWithQueue } from "@/server/drops/service";
import { ButtonLink } from "@/components/ui/button";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";
import { formatLaunchDate } from "@/lib/drops";
export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <main id="dashboard-loading" className="workspace container">
          <Heading as="h1" variant="section">Your workspace</Heading>
          <p role="status">Loading your launches…</p>
        </main>
      }
    >
      <LaunchList />
    </Suspense>
  );
}
async function LaunchList() {
  await requireOrganizer();
  const launches = await listOwnDropsWithQueue();
  return (
    <main id="main-content" className="workspace container">
      <div className="workspace-heading">
        <div>
          <Eyebrow>Your workspace</Eyebrow>
          <Heading as="h1">
            What’s <em>next?</em>
          </Heading>
        </div>
        <ButtonLink href="/dashboard/drops/new">Create a launch</ButtonLink>
      </div>
      {launches.length ? (
        <ul className="launch-list">
          {launches.map((drop) => (
            <li key={drop.id}>
              <Link href={`/dashboard/drops/${drop.id}`} className="launch-row">
                <div>
                  <span className="eyebrow">{drop.status}</span>
                  <h2>{drop.title}</h2>
                  <span className="field-help">/d/{drop.slug}</span>
                </div>
                <div className="launch-row-details">
                  <span>
                    {drop.capacity.toLocaleString("en")} {drop.capacity === 1 ? "invitation" : "invitations"} planned
                  </span>
                  <span>{drop.queue.total.toLocaleString("en")} in line · {drop.queue.waiting.toLocaleString("en")} waiting</span>
                  <span>{drop.queue.activeOffers.toLocaleString("en")} active offers · {drop.queue.confirmedClaims.toLocaleString("en")} confirmed</span>
                  <span>{drop.queue.availableCapacity.toLocaleString("en")} available · {drop.queue.expiredOffers.toLocaleString("en")} expired offers</span>
                  <span className="field-help">{drop.canJoin ? "Accepting entries" : drop.status === "scheduled" ? "Opens at launch time" : drop.status === "draft" ? "Private draft" : "New entries closed"}</span>
                  <time dateTime={drop.startsAt}>
                    {formatLaunchDate(drop.startsAt)}
                  </time>
                </div>
                <span aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-launches">
          <Heading as="h2" variant="item">
            Your first launch starts here.
          </Heading>
          <Text>
            Give your next idea a name, a date, and a place for people to
            gather.
          </Text>
        </div>
      )}
      <p className="workspace-note">
        Counts reflect saved entries, timed offers, and confirmed invitations. Open a launch to refresh its latest counts.
      </p>
    </main>
  );
}
