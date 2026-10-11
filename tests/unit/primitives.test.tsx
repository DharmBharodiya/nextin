import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button, ButtonLink } from "@/components/ui/button";
import { Heading } from "@/components/ui/typography";
import { RoutePlaceholder } from "@/components/route-placeholder";
import ErrorPage from "@/app/error";

describe("accessible primitives", () => {
  it("lets visitors retry a failed page", () => {
    const reset = vi.fn();
    render(<ErrorPage reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
  it("uses a native button without accidentally submitting a form", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Continue</Button>);
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
  it("keeps disabled controls noninteractive", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Continue
      </Button>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });
  it("renders navigation as a link and preserves heading semantics", () => {
    render(
      <>
        <ButtonLink href="/login">Sign in</ButtonLink>
        <Heading as="h1" variant="hero">
          Nextin
        </Heading>
      </>,
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nextin",
    );
  });
  it("states placeholder limitations and provides a return path", () => {
    render(
      <RoutePlaceholder
        title="App preview"
        description="Coming next."
        dashboard
      />,
    );
    expect(screen.getByText(/claims are not available yet/)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Nextin" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByRole("link", { name: "Create a launch preview" }),
    ).toHaveAttribute("href", "/dashboard/drops/new");
  });
});
