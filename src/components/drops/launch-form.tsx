"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { themes, type LaunchErrors } from "@/lib/drops";

export function LaunchForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<LaunchErrors>({});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setErrors({});
    try {
      const response = await fetch("/api/drops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: data.get("title"),
          description: data.get("description"),
          slug: data.get("slug"),
          capacity: Number(data.get("capacity")),
          startsAt: new Date(String(data.get("startsAt"))).toISOString(),
          visualTheme: data.get("visualTheme"),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Please try again.");
        setErrors(result.fieldErrors || {});
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("We couldn’t save your launch. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const fieldProps = (name: keyof LaunchErrors) => ({
    id: name,
    name,
    disabled: busy,
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });
  const feedback = (name: keyof LaunchErrors) =>
    errors[name] ? (
      <p className="field-error" id={`${name}-error`}>
        {errors[name]}
      </p>
    ) : null;
  return (
    <form className="form-stack launch-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="title">Launch title</label>
        <input
          {...fieldProps("title")}
          required
          maxLength={120}
          placeholder="Something worth waiting for"
        />
        {feedback("title")}
      </div>
      <div className="field">
        <label htmlFor="description">Description</label>
        <textarea
          {...fieldProps("description")}
          maxLength={2000}
          rows={4}
          placeholder="Tell people what you’re launching."
        />
        {feedback("description")}
      </div>
      <div className="field">
        <label htmlFor="slug">Public URL slug</label>
        <input
          {...fieldProps("slug")}
          required
          maxLength={80}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          placeholder="your-next-idea"
          autoCapitalize="none"
          spellCheck={false}
        />
        <p className="field-help">
          nextin / d / your-next-idea · lowercase letters, numbers, hyphens
        </p>
        {feedback("slug")}
      </div>
      <div className="form-columns">
        <div className="field">
          <label htmlFor="capacity">Invitation capacity</label>
          <input
            {...fieldProps("capacity")}
            type="number"
            required
            min={1}
            max={2147483647}
            step={1}
            defaultValue={100}
          />
          {feedback("capacity")}
        </div>
        <div className="field">
          <label htmlFor="startsAt">Launch time</label>
          <input {...fieldProps("startsAt")} type="datetime-local" required />
          <p className="field-help">
            Uses your device’s local timezone. Stored as a UTC instant.
          </p>
          {feedback("startsAt")}
        </div>
      </div>
      <div className="field">
        <label htmlFor="visualTheme">Visual theme</label>
        <select {...fieldProps("visualTheme")} defaultValue="minimal">
          {themes.map((theme) => (
            <option key={theme} value={theme}>
              {theme[0].toUpperCase() + theme.slice(1)}
            </option>
          ))}
        </select>
        {feedback("visualTheme")}
      </div>
      {error && (
        <p className="form-message" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save draft"}
        </Button>
        <p className="field-help">Only you can see a draft.</p>
      </div>
    </form>
  );
}
