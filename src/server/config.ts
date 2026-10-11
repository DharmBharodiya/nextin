import "server-only";

export class ConfigurationError extends Error {
  constructor(field: string) {
    super(`${field} is not configured correctly.`);
    this.name = "ConfigurationError";
  }
}

export function getAppOrigin() {
  try {
    const url = new URL(process.env.APP_URL || "");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      !(url.protocol === "https:" || (local && url.protocol === "http:"))
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new ConfigurationError("APP_URL");
  }
}
