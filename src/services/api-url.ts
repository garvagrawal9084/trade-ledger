export function resolveApiUrl(
  configuredUrl: string | undefined,
  development: boolean,
  developmentHost?: string,
) {
  const configured = configuredUrl?.trim();
  if (configured) {
    const url = new URL(configured);
    if (
      (url.protocol !== "https:" && (!development || url.protocol !== "http:")) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error("Configure a valid public backend URL.");
    }
    return url.toString().replace(/\/+$/, "");
  }

  if (!development || !developmentHost) {
    throw new Error("Set EXPO_PUBLIC_API_URL to the backend address.");
  }

  // Metro's host changes with the development machine's local network address.
  const host = new URL(
    developmentHost.includes("://") ? developmentHost : `http://${developmentHost}`,
  ).hostname;

  return `http://${host}:3000`;
}
