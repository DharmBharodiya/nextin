import type { ReactNode } from "react";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";

export function PasswordShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <main id="main-content" className="auth-main container">
      <div className="auth-intro">
        <Eyebrow>Nextin / Account access</Eyebrow>
        <Heading as="h1" variant="section">
          A fresh way
          <br />
          <em>back in.</em>
        </Heading>
        <Text>{intro}</Text>
      </div>
      <div className="auth-panel">
        <h2>{title}</h2>
        {children}
      </div>
    </main>
  );
}
