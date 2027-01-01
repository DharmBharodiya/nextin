import { redirect } from "next/navigation";
import { getVerifiedOrganizer } from "@/lib/auth/identity";
import { safeReturnPath } from "@/lib/auth/redirects";
import { authIsConfigured } from "@/lib/auth/config";
import { AuthForm } from "./auth-form";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";

export async function AuthPage({
  mode,
  searchParams,
}: {
  mode: "signin" | "signup";
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnPath(params.next);
  const organizer = await getVerifiedOrganizer();
  if (organizer) redirect(returnTo);
  const signup = mode === "signup";
  const visitor = returnTo.startsWith("/d/");
  const confirmationError = params.message === "confirmation-error";
  return (
    <main id="main-content" className="auth-main container">
      <div className="auth-intro">
        <Eyebrow>Nextin / Your next beginning</Eyebrow>
        <Heading as="h1" variant="section">
          {signup ? (
            <>
              Make room for
              <br />
              <em>what’s next.</em>
            </>
          ) : (
            <>
              Good to have
              <br />
              <em>you back.</em>
            </>
          )}
        </Heading>
        <Text>
          {visitor
            ? "Verify your email to join this launch. Your place stays with your account."
            : signup
              ? "Create an account to give your next beta a home."
              : "Sign in to create and manage your launches."}
        </Text>
      </div>
      <div className="auth-panel">
        <h2>{signup ? "Create your account" : "Sign in to Nextin"}</h2>
        {confirmationError && (
          <p className="form-message" role="alert">
            We couldn’t finish automatic sign-in. This link may have expired or
            been opened in another browser. If your email is confirmed, sign in
            below; otherwise use the original confirmation link in the browser
            where you signed up.
          </p>
        )}
        {params.message === "signed-out" && (
          <p className="form-message" role="status">
            You’re signed out.
          </p>
        )}
        {params.message === "password-updated" && (
          <p className="form-message" role="status">
            Your password was changed and you’ve been signed out everywhere. Sign
            in with your new password.
          </p>
        )}
        {params.message === "password-updated-only" && (
          <p className="form-message" role="alert">
            Your password was changed, but we couldn’t confirm that your other
            devices were signed out. Reset your password again to retry.
          </p>
        )}
        <AuthForm
          mode={mode}
          returnTo={returnTo}
          configured={authIsConfigured()}
        />
      </div>
    </main>
  );
}
