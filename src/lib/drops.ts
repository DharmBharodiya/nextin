import { z } from "zod";
export const themes = ["minimal", "editorial", "poster"] as const;
export const launchSchema = z.strictObject({
  title: z.string().trim().min(1, "Add a launch title.").max(120),
  description: z.string().trim().max(2000),
  slug: z
    .string()
    .trim()
    .min(1, "Choose a public URL.")
    .max(80)
    .regex(
      /^[a-z0-9]+(-[a-z0-9]+)*$/,
      "Use lowercase letters, numbers, and single hyphens.",
    ),
  capacity: z
    .number()
    .int("Capacity must be a whole number.")
    .positive("Capacity must be positive.")
    .max(2147483647),
  startsAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value)),
  visualTheme: z.enum(themes),
});
export type Launch = {
  id: string;
  title: string;
  description: string;
  slug: string;
  capacity: number;
  startsAt: string;
  status: "draft" | "scheduled" | "live" | "paused" | "ended";
  visualTheme: (typeof themes)[number];
};
export type LaunchErrors = Partial<
  Record<keyof z.input<typeof launchSchema>, string>
>;
export function formatLaunchDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(new Date(value));
}
