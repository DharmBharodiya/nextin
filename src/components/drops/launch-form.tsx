"use client";
import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { themes, type LaunchErrors, type Launch } from "@/lib/drops";

const subscribe = () => () => {};
function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

export function LaunchForm({ initial }: { initial?: Launch }) {
  const instance = useId();
  const fieldId = (name: string) =>
    `launch-${initial?.id ?? "new"}-${instance}-${name}`;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<LaunchErrors>({});
  const [success, setSuccess] = useState("");
  const localStart = useSyncExternalStore(
    subscribe,
    () => (initial ? localDate(initial.startsAt) : ""),
    () => "",
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setErrors({});
    setSuccess("");
    try {
      const response = await fetch(
        initial ? `/api/drops/${initial.id}` : "/api/drops",
        {
          method: initial ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: data.get("title"),
            description: data.get("description"),
            slug: data.get("slug"),
            capacity: Number(data.get("capacity")),
            startsAt: new Date(String(data.get("startsAt"))).toISOString(),
            visualTheme: data.get("visualTheme"),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Please try again.");
        setErrors(result.fieldErrors || {});
        return;
      }
      if (!initial) {
        form.reset();
        router.push("/dashboard");
      } else setSuccess("Launch saved.");
      router.refresh();
    } catch {
      setError("We couldn’t save your launch. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const fieldProps = (name: keyof LaunchErrors) => ({
    id: fieldId(name),
    name,
    disabled: busy || initial?.status === "ended",
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${fieldId(name)}-error` : undefined,
  });
  const feedback = (name: keyof LaunchErrors) =>
    errors[name] ? (
      <p className="field-error" id={`${fieldId(name)}-error`}>
        {errors[name]}
      </p>
    ) : null;
  return (
    <form className="form-stack launch-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor={fieldId("title")}>Launch title</label>
        <input
          {...fieldProps("title")}
          required
          maxLength={120}
          defaultValue={initial?.title}
          placeholder="Something worth waiting for"
        />
        {feedback("title")}
      </div>
      <div className="field">
        <label htmlFor={fieldId("description")}>Description</label>
        <textarea
          {...fieldProps("description")}
          maxLength={2000}
          rows={4}
          defaultValue={initial?.description}
          placeholder="Tell people what you’re launching."
        />
        {feedback("description")}
      </div>
      <div className="field">
        <label htmlFor={fieldId("slug")}>Public URL slug</label>
        <input
          {...fieldProps("slug")}
          required
          maxLength={80}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          placeholder="your-next-idea"
          autoCapitalize="none"
          defaultValue={initial?.slug}
          readOnly={!!initial && initial.status !== "draft"}
          spellCheck={false}
        />
        <p className="field-help">
          nextin / d / your-next-idea · lowercase letters, numbers, hyphens
        </p>
        {feedback("slug")}
      </div>
      <div className="form-columns">
        <div className="field">
          <label htmlFor={fieldId("capacity")}>Invitation capacity</label>
          <input
            {...fieldProps("capacity")}
            type="number"
            required
            min={1}
            max={2147483647}
            step={1}
            defaultValue={initial?.capacity ?? 100}
          />
          {feedback("capacity")}
        </div>
        <div className="field">
          <label htmlFor={fieldId("startsAt")}>Launch time</label>
          <input
            key={localStart}
            {...fieldProps("startsAt")}
            type="datetime-local"
            required
            defaultValue={localStart}
          />
          <p className="field-help">
            Uses your device’s local timezone. Stored as a UTC instant.
          </p>
          {feedback("startsAt")}
        </div>
      </div>
      <div className="field">
        <label htmlFor={fieldId("visualTheme")}>Visual theme</label>
        <select
          {...fieldProps("visualTheme")}
          defaultValue={initial?.visualTheme ?? "minimal"}
        >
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
      {success && (
        <p className="form-message" role="status">
          {success}
        </p>
      )}
      <div className="form-actions">
        <Button type="submit" disabled={busy || initial?.status === "ended"}>
          {busy ? "Saving…" : initial ? "Save changes" : "Save draft"}
        </Button>
        <p className="field-help">
          {initial?.status === "ended"
            ? "This launch has ended."
            : !initial || initial.status === "draft"
              ? "Only you can see a draft."
              : "Updates appear on your public launch page."}
        </p>
      </div>
    </form>
  );
}
