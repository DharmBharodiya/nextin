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
        <main id="main-content" className="workspace container" role="status">
          Loading your launches…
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
        Queue counts reflect saved entries. No invitations are being allocated yet.
      </p>
    </main>
  );
}
