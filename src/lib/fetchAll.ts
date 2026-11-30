/**
 * Fetch EVERY row of a Supabase query, paging past PostgREST's ~1000-row cap.
 *
 * A plain `.select()` returns at most ~1000 rows in one response. For tables
 * that grow one row per employee per day (attendance, check-ins) or per request
 * (leave/OT), that cap is hit quickly, and with an `order()` the rows past the
 * cap are silently dropped — e.g. the earliest days of a month vanish and show
 * as "absent". Pass a factory that applies `.range(from, to)` to the query so
 * the ordering/filters repeat on every page; the chunks are concatenated.
 *
 * Throws on the first page error (so React Query / withRetry can retry).
 */
export async function fetchAllRows<T = any>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  // Delegates to the parallel version: page 1 first, then the remaining pages
  // concurrently. Same result as the old sequential loop, ~N× fewer round-trips.
  return fetchAllRowsFast<T>(buildQuery, pageSize);
}

/**
 * Optimistic concurrent pagination: fetch page 1 first, then if more pages
 * exist, fire them all in parallel.  ~3× faster than sequential fetchAllRows
 * for queries that span 2-4 pages (e.g. attendance: 88 emp × 31 days ≈ 2,700).
 */
export async function fetchAllRowsFast<T = any>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const { data: first, error } = await buildQuery(0, pageSize - 1);
  if (error) throw new Error(error.message || "โหลดข้อมูลไม่สำเร็จ");
  const firstChunk = (first || []) as T[];
  if (firstChunk.length < pageSize) return firstChunk;

  const remaining: Promise<T[]>[] = [];
  for (let from = pageSize; ; from += pageSize) {
    const offset = from;
    remaining.push(
      Promise.resolve(buildQuery(offset, offset + pageSize - 1)).then(({ data, error: e }) => {
        if (e) throw new Error(e.message || "โหลดข้อมูลไม่สำเร็จ");
        return (data || []) as T[];
      }),
    );
    // Cap concurrent pages: Supabase answers 504 under burst load, so don't
    // fire more than 6 at once; after that fall back to sequential paging.
    if (remaining.length >= 6) break;
  }

  const pages = await Promise.all(remaining);
  const all = [...firstChunk];
  for (const page of pages) {
    all.push(...page);
    if (page.length < pageSize) return all;
  }
  // Edge case: all 10 extra pages were full — continue sequentially
  let from = (remaining.length + 1) * pageSize;
  for (; ; from += pageSize) {
    const { data, error: e } = await buildQuery(from, from + pageSize - 1);
    if (e) throw new Error(e.message || "โหลดข้อมูลไม่สำเร็จ");
    const chunk = (data || []) as T[];
    all.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return all;
}
