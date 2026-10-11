"use client";

import { Button } from "@/components/ui/button";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main-content" className="placeholder" data-theme="light">
      <div className="container placeholder-content">
        <Eyebrow>Nextin / Something went wrong</Eyebrow>
        <Heading as="h1" variant="section">
          Let’s try that again.
        </Heading>
        <Text>The page could not be loaded. Try again to continue.</Text>
        <Button onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
