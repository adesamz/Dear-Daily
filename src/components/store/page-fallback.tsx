import { Skeleton } from "@/components/ui/skeleton";

/** Shown while a dynamic-route page streams in (App Shell for slugs not prerendered at build). */
export function PageFallback() {
  return (
    <div className="container-page py-10 sm:py-14" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-40" />
      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full rounded-[2rem]" />
        <div className="space-y-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </div>
  );
}
