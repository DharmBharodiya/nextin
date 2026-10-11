import type { Metadata } from "next";
import { RoutePlaceholder } from "@/components/route-placeholder";
export const metadata: Metadata = {
  title: "Sign in preview",
  robots: { index: false, follow: false },
};
export default function LoginPage() {
  return (
    <RoutePlaceholder
      title="Your next launch starts here."
      description="Secure organizer sign-in is coming next, powered by Supabase Auth."
    />
  );
}
