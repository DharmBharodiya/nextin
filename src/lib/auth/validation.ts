import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(254);
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use no more than 128 characters.");

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128),
});
export const signUpSchema = signInSchema.extend({ password: newPassword });
export const requestResetSchema = z.object({ email });
export const resetPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords don’t match.",
  });

export type AuthFormState = {
  error?: string;
  success?: string;
  fieldErrors?: { email?: string; password?: string; confirmPassword?: string };
};
