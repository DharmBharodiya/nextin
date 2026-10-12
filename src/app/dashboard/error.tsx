"use client";
import { Button } from "@/components/ui/button";
import { Heading, Text } from "@/components/ui/typography";
export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <main id="main-content" className="container placeholder">
      <Heading as="h1" variant="section">
        A moment, please.
      </Heading>
      <Text>We couldn’t load your workspace. Try again shortly.</Text>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
