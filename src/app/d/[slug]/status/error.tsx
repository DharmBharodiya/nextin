"use client";
import { Button } from "@/components/ui/button";
export default function WaitingRoomError({ reset }: { reset: () => void }) {
  return <main id="main-content" className="workspace container" data-theme="light">
    <h1 className="heading heading--section">Let’s try that again.</h1>
    <p className="waiting-copy" role="alert">We couldn’t load this waiting room. Retry to check whether you’ve joined.</p>
    <Button onClick={reset}>Retry waiting room</Button>
  </main>;
}
