import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicDrop } from "@/server/drops/service";
import { getAppOrigin } from "@/server/config";
import { formatLaunchDate } from "@/lib/drops";
import { Countdown } from "@/components/drops/countdown";
import { ButtonLink } from "@/components/ui/button";
import { Heading } from "@/components/ui/typography";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const drop = await getPublicDrop((await params).slug);
  if (!drop) notFound();
  const url = new URL(`/d/${drop.slug}`, getAppOrigin()).toString();
  const image = {
    url: `${url}/opengraph-image`,
    width: 1200,
    height: 630,
    alt: drop.title,
  };
  return {
    metadataBase: new URL(getAppOrigin()),
    title: drop.title,
    description: drop.description || "A limited-access launch on Nextin.",
    robots: { index: true, follow: true },
    alternates: {
      canonical: url,
    },
    openGraph: {
      type: "website",
      siteName: "Nextin",
      title: drop.title,
      description: drop.description || "A limited-access launch on Nextin.",
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: drop.title,
      description: drop.description || "A limited-access launch on Nextin.",
      images: [image],
    },
  };
}
export default function PublicDropPage(props: Props) {
  return (
    <Suspense
      fallback={
        <main id="public-launch-loading" className="workspace container">
          <Heading as="h1" variant="section">Your next launch</Heading>
          <p role="status">Loading launch…</p>
        </main>
      }
    >
      <PublicLaunch {...props} />
    </Suspense>
  );
}
async function PublicLaunch({ params }: Props) {
  const drop = await getPublicDrop((await params).slug);
  if (!drop) notFound();
  const asOf = drop.asOf;
  return (
    <div
      className={`public-launch public-launch--${drop.visualTheme}`}
      data-theme={drop.visualTheme === "poster" ? "dark" : "light"}
    >
      <header className="app-header container">
        <Link href="/" className="wordmark" aria-label="Nextin home">
          nextin<span aria-hidden="true">↗</span>
        </Link>
        <span className="eyebrow">A place for what’s next</span>
      </header>
      <main id="main-content" className="public-launch-main container">
        <p className="eyebrow">{drop.status} / Limited access</p>
        <h1>{drop.title}</h1>
        {drop.description && (
          <p className="public-description">{drop.description}</p>
        )}
        <div className="public-details">
          <div>
            <p className="eyebrow">Launch date</p>
            <time dateTime={drop.startsAt}>
              {formatLaunchDate(drop.startsAt)}
            </time>
          </div>
          <div>
            <p className="eyebrow">Invitation capacity</p>
            <p>{drop.capacity.toLocaleString("en")} {drop.capacity === 1 ? "invitation" : "invitations"} planned</p>
          </div>
        </div>
        {drop.status !== "paused" && drop.status !== "ended" ? (
          <Countdown startsAt={drop.startsAt} asOf={asOf} />
        ) : (
          <p className="countdown-arrived">
            {drop.status === "paused"
              ? "This launch is paused."
              : "This launch has ended."}
          </p>
        )}
        <div className="queue-preview">
          <ButtonLink href={`/d/${drop.slug}/status`}>Enter waiting room</ButtonLink>
          <p className="field-help">
            Verify your email to keep one place in line. Offers are time-limited and require a successful claim.
          </p>
        </div>
      </main>
    </div>
  );
}
