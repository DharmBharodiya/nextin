import { z } from "zod";

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(254),
  password: z.string().min(1, "Enter your password.").max(128),
});
export const signUpSchema = signInSchema.extend({
  password: z
    .string()
    .min(8, "Use at least 8 characters.")
    .max(128, "Use no more than 128 characters."),
});

export type AuthFormState = {
  error?: string;
  success?: string;
  fieldErrors?: { email?: string; password?: string };
};
