import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/(auth)/actions", () => ({ authenticate: vi.fn() }));
import { LaunchForm } from "@/components/drops/launch-form";
import { AuthForm } from "@/components/auth/auth-form";
it("labels retain their own controls when previous route forms remain mounted", () => {
  const { container } = render(
    <>
      <div hidden>
        <LaunchForm />
        <AuthForm mode="signup" returnTo="/dashboard" configured />
      </div>
      <LaunchForm
        initial={{
          id: "test-drop",
          title: "Editing",
          description: "",
          slug: "editing",
          capacity: 10,
          startsAt: "2030-01-01T12:00:00Z",
          status: "draft",
          visualTheme: "minimal",
        }}
      />
      <AuthForm mode="signin" returnTo="/dashboard" configured />
    </>,
  );
  const forms = container.querySelectorAll("form");
  const ids = [...container.querySelectorAll("[id]")].map(
    (element) => element.id,
  );
  expect(new Set(ids).size).toBe(ids.length);
  for (const form of forms)
    for (const label of form.querySelectorAll("label")) {
      expect(label.control).not.toBeNull();
      expect(form.contains(label.control)).toBe(true);
    }
});
