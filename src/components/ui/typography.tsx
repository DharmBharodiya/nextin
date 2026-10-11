import type { ComponentProps } from "react";

type HeadingTag = "h1" | "h2" | "h3";
export function Heading({
  as: Tag = "h2",
  variant = "section",
  className = "",
  ...props
}: ComponentProps<"h2"> & {
  as?: HeadingTag;
  variant?: "hero" | "section" | "item" | "closing";
}) {
  return (
    <Tag className={`heading heading--${variant} ${className}`} {...props} />
  );
}

export function Text({
  variant = "body",
  className = "",
  ...props
}: ComponentProps<"p"> & { variant?: "body" | "lead" | "caption" }) {
  return <p className={`text text--${variant} ${className}`} {...props} />;
}

export function Eyebrow({ className = "", ...props }: ComponentProps<"p">) {
  return <p className={`eyebrow ${className}`} {...props} />;
}
