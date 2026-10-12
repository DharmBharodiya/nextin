import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/auth/identity";
import { getOwnDrop, LaunchError } from "@/server/drops/service";
import { getAppOrigin } from "@/server/config";
import { LaunchForm } from "@/components/drops/launch-form";
import { LaunchControls } from "@/components/drops/launch-controls";
import { Eyebrow, Heading } from "@/components/ui/typography";
export default function DropPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="workspace container" role="status">
          Loading launch…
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
    drop = await getOwnDrop(id);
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
      <LaunchForm initial={drop} />
      <p className="workspace-note">
        Queue joining and authoritative invitation statistics arrive in Day 3.
      </p>
    </main>
  );
}
