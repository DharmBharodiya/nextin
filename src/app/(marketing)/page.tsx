import { ArrowUpRight, ButtonLink } from "@/components/ui/button";
import { Heading, Text, Eyebrow } from "@/components/ui/typography";

const steps = [
  {
    title: "Make it yours.",
    description:
      "Give your beta a home. Set the invitation limit, choose a launch time, and put your product front and center.",
  },
  {
    title: "Share one link.",
    description:
      "A public launch page for your next release. A clear place for people to verify their email and join in order.",
  },
  {
    title: "Let the next person in.",
    description:
      "Time-limited invitations, claimed one at a time. When an offer expires, its spot goes to the next person waiting.",
  },
];

export default function Home() {
  return (
    <main id="main-content">
      <section className="hero container" aria-labelledby="hero-title">
        <Eyebrow>
          <span className="eyebrow-line" aria-hidden="true" /> The launch layer
          for what’s next
        </Eyebrow>
        <Heading as="h1" id="hero-title" variant="hero">
          <span className="hero-line">Everybody wants in.</span>{" "}
          <em className="hero-serif">We keep it fair.</em>
        </Heading>
        <div className="hero-bottom">
          <Text variant="lead" className="hero-description">
            Big ideas. Limited invitations. A fair way in.
            <br className="desktop-break" /> Launch your next beta with a queue
            that gives
            <br className="desktop-break" /> everyone their turn.
          </Text>
          <div className="hero-actions">
            <ButtonLink href="#how-it-works">
              Explore the idea <ArrowUpRight />
            </ButtonLink>
            <Text variant="caption">
              For developers &amp; independent makers
            </Text>
          </div>
        </div>
        <div className="hero-footnote">
          <span>Free beta access. Thoughtfully allocated.</span>
          <span>Currently in development</span>
        </div>
      </section>

      <section
        className="intro-section"
        id="the-idea"
        aria-labelledby="idea-title"
        data-theme="light"
      >
        <div className="container intro-grid">
          <div>
            <Eyebrow>01 / The idea</Eyebrow>
            <Heading as="h2" id="idea-title" variant="section">
              You build the next thing.
              <br />
              <em>Make room for it.</em>
            </Heading>
          </div>
          <div className="intro-copy">
            <Text variant="lead">
              Your first users deserve a clear way in. You deserve to launch at
              your own pace.
            </Text>
            <Text>
              Nextin is being built for that moment between “it’s ready” and
              “everyone’s here.” A branded launch page, an orderly queue, and
              invitations that respect your capacity.
            </Text>
            <a className="text-link" href="#how-it-works">
              A little structure. A better beginning. <ArrowUpRight />
            </a>
          </div>
        </div>
      </section>

      <section
        className="process-section container"
        id="how-it-works"
        aria-labelledby="process-title"
      >
        <div className="section-heading">
          <Eyebrow>02 / The intended journey</Eyebrow>
          <Heading as="h2" id="process-title" variant="section">
            From ready to <em>let’s go.</em>
          </Heading>
          <Text>One launch. One link. Everyone in order.</Text>
        </div>
        <ol className="process-list">
          {steps.map((step, index) => (
            <li key={step.title}>
              <span className="step-number">0{index + 1}</span>
              <Heading as="h3" variant="item">
                {step.title}
              </Heading>
              <Text>{step.description}</Text>
            </li>
          ))}
        </ol>
        <p className="process-note">
          Verified queues now keep your place. Timed offers and confirmed
          invitations are ready to try.
        </p>
      </section>

      <section
        className="closing-section container"
        aria-labelledby="closing-title"
      >
        <Eyebrow>Small beginnings. Fair access.</Eyebrow>
        <Heading as="h2" id="closing-title" variant="closing">
          Something good
          <br />
          is <em>next in line.</em>
        </Heading>
        <div className="closing-bottom">
          <Text>
            We’re laying the foundation.
            <br />
            Take a look at what’s coming.
          </Text>
          <ButtonLink href="/dashboard" variant="outline">
            Preview the app foundation <ArrowUpRight />
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}
