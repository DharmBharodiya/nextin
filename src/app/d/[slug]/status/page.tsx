import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireVisitor } from "@/lib/auth/identity";
import { getPublicDrop } from "@/server/drops/service";
import { getMyQueueStatus } from "@/server/admission/service";
import { QueueError } from "@/server/admission/queue";
import { WaitingRoom } from "@/components/queue/waiting-room";
export const metadata: Metadata = { title: "Your waiting room", robots: { index: false, follow: false } };
type Props = { params: Promise<{ slug: string }> };
export default function StatusPage(props: Props) {
  return (
    <Suspense fallback={<main id="main-content" className="workspace container" role="status">Loading your waiting room…</main>}>
      <VerifiedRoom {...props} />
    </Suspense>
  );
}
async function VerifiedRoom({ params }: Props) {
  const { slug } = await params;
  if (!(await getPublicDrop(slug))) notFound();
  await requireVisitor(`/d/${slug}/status`);
  let snapshot;
  try {
    snapshot = await getMyQueueStatus(slug);
  } catch (error) {
    if (error instanceof QueueError && error.status === 404) notFound();
    throw new Error("Your waiting room is temporarily unavailable.");
  }
  return <WaitingRoom key={slug} initial={snapshot} />;
}
