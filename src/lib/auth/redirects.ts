export function safeReturnPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 2000 ||
    /[\\\u0000-\u0020]|%2f|%5c|%0[ad]/i.test(value)
  )
    return "/dashboard";
  try {
    const url = new URL(value, "https://nextin.invalid");
    const visitorPath = /^\/d\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/status)?$/.exec(
      url.pathname,
    );
    const allowed =
      url.pathname === "/dashboard" ||
      url.pathname.startsWith("/dashboard/") ||
      (visitorPath !== null && visitorPath[1].length <= 80);
    if (
      !value.startsWith("/") ||
      url.origin !== "https://nextin.invalid" ||
      !allowed
    )
      return "/dashboard";
    return `${url.pathname}${url.search}`;
  } catch {
    return "/dashboard";
  }
}
