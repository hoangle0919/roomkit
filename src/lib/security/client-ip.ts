// Best-effort client IP for rate-limit keys. Trusts X-Forwarded-For, which
// is only safe because the deployment target (see docs/DEPLOYMENT.md) sits
// behind a reverse proxy/load balancer that sets it — never trust this for
// anything beyond coarse abuse throttling.

function firstForwardedIp(value: string | null): string | null {
  if (!value) return null;
  return value.split(",")[0]?.trim() || null;
}

export function clientIpFromHeaders(headerList: Headers): string {
  return (
    firstForwardedIp(headerList.get("x-forwarded-for")) ??
    headerList.get("x-real-ip") ??
    "unknown"
  );
}
