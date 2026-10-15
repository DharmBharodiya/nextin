import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/auth/identity";
import { getOwnDrop, LaunchError } from "@/server/drops/service";
import { getAppOrigin } from "@/server/config";
import { ShareStudio } from "@/components/drops/share-studio";
import { Eyebrow, Heading } from "@/components/ui/typography";
type Props = { params: Promise<{ id: string }> };
export default function SharePage(props: Props) {
  return (
    <Suspense
      fallback={
        <main id="share-studio-loading" className="workspace container">
          <Heading as="h1" variant="section">Your share studio</Heading>
          <p role="status">Loading share studio…</p>
        </main>
      }
    >
      <Studio {...props} />
    </Suspense>
  );
}
async function Studio({ params }: Props) {
  const { id } = await params;
  await requireOrganizer(`/dashboard/drops/${id}/share`);
  let drop;
  try {
    drop = await getOwnDrop(id);
  } catch (error) {
    if (error instanceof LaunchError && error.status === 404) notFound();
    throw new Error("Your share studio is temporarily unavailable.");
  }
  return (
    <main id="main-content" className="workspace container">
      <div className="workspace-intro">
        <Eyebrow>{drop.title} / Share studio</Eyebrow>
        <Heading as="h1">
          A launch <em>worth sharing.</em>
        </Heading>
        <p className="workspace-description">
          A little space for a big announcement.
        </p>
      </div>
      <ShareStudio
        drop={drop}
        publicURL={new URL(`/d/${drop.slug}`, getAppOrigin()).toString()}
      />
    </main>
  );
}
