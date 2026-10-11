import { ButtonLink } from "@/components/ui/button";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";

export function RoutePlaceholder({
  title,
  description,
  dashboard = false,
}: {
  title: string;
  description: string;
  dashboard?: boolean;
}) {
  return (
    <main id="main-content" className="placeholder" data-theme="light">
      <div className="container placeholder-content">
        <Eyebrow>Nextin / App foundation</Eyebrow>
        <Heading as="h1" variant="section">
          {title}
        </Heading>
        <Text variant="lead">{description}</Text>
        <Text>
          This is a preview of a future route. Authentication, launch creation,
          queue joining, and claims are not available yet.
        </Text>
        {dashboard && (
          <nav className="placeholder-nav" aria-label="Future app routes">
            <ButtonLink href="/dashboard/drops/new">
              Create a launch preview
            </ButtonLink>
            <ButtonLink href="/d/preview" variant="outline">
              Public launch preview
            </ButtonLink>
          </nav>
        )}
        <ButtonLink href="/" variant="outline">
          Back to Nextin
        </ButtonLink>
      </div>
    </main>
  );
}
