/** Loading frame shared by module pages while records stream in. */
export function ModuleSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <div className="h-8 w-48 rounded-lg bg-muted" />
          <div className="mt-2 h-4 w-72 rounded bg-muted" />
        </div>
        <div className="h-9 w-32 rounded-lg bg-muted" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-muted" />
        ))}
      </div>
      <div className="mt-6 space-y-2 rounded-xl border p-5">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="h-9 rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}
