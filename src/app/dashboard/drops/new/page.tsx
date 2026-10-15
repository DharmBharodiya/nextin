import { Suspense } from "react";
import { requireOrganizer } from "@/lib/auth/identity";
import { LaunchForm } from "@/components/drops/launch-form";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";
export default function NewDropPage() {
  return (
    <Suspense
      fallback={
        <main id="launch-builder-loading" className="workspace container">
          <Heading as="h1" variant="section">A new beginning</Heading>
          <p role="status">Loading launch builder…</p>
        </main>
      }
    >
      <Builder />
    </Suspense>
  );
}
async function Builder() {
  await requireOrganizer("/dashboard/drops/new");
  return (
    <main id="main-content" className="workspace container">
      <div className="workspace-intro">
        <Eyebrow>01 / A new beginning</Eyebrow>
        <Heading as="h1">
          Make space for
          <br />
          <em>something new.</em>
        </Heading>
        <Text variant="lead">
          Start with the essentials. Publish when you’re ready.
        </Text>
      </div>
      <LaunchForm />
    </main>
  );
}
