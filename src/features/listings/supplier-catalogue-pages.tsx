import Link from "next/link";

type Query = Record<string, string | string[] | undefined>;

export function SupplierCataloguePages({ path, query, next, unavailable }: {
  path: string; query: Query; next?: string; unavailable?: boolean;
}) {
  if (unavailable) return <p className="text-label text-muted-foreground" role="status">Supplier listings are temporarily unavailable.</p>;
  if (!next && typeof query.supplierAfter !== "string") return null;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "supplierAfter") continue;
    for (const entry of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, entry);
  }
  const first = params.size ? `${path}?${params}` : path;
  if (next) params.set("supplierAfter", next);
  const linkClass = "focus-ring inline-flex min-h-touch items-center rounded text-label font-semibold text-link";
  return <nav aria-label="Supplier listing pages" className="flex flex-wrap gap-x-4">
    {typeof query.supplierAfter === "string" && <Link className={linkClass} href={first} prefetch={false}>First supplier listings</Link>}
    {next && <Link className={linkClass} href={`${path}?${params}`} prefetch={false}>More supplier listings</Link>}
  </nav>;
}
