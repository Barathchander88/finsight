function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-2xl bg-muted/70 ${className}`} />;
}

export function OverviewSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading your overview">
      <div className="mb-6 space-y-2">
        <Block className="h-9 w-64 rounded-lg" />
        <Block className="h-4 w-80 rounded-md" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Block className="h-80" />
        <Block className="h-80" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Block key={i} className="h-[8.5rem] rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Block className="h-72" />
        <Block className="h-72" />
      </div>
    </div>
  );
}
