import { Heading } from "@/components/ui/typography";
export default function DashboardLoading() {
  return (
    <main id="workspace-route-loading" className="container placeholder">
      <Heading as="h1" variant="section">Your workspace</Heading>
      <p role="status">Loading your launches…</p>
    </main>
  );
}
