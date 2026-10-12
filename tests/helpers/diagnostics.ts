export function safeTestDiagnostic(error: unknown) {
  let message = error instanceof Error ? error.message : "Unknown test failure";
  for (const [name, value] of Object.entries(process.env)) {
    if (!value || !/SUPABASE|DATABASE|E2E_TEST/.test(name)) continue;
    message = message.replaceAll(value, "[redacted]");
    if (/DATABASE_URL/.test(name)) {
      try {
        const password = decodeURIComponent(new URL(value).password);
        if (password) message = message.replaceAll(password, "[redacted]");
      } catch {}
    }
  }
  return message.slice(0, 1000);
}
