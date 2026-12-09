"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-3 px-6 py-24 text-sm">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="text-muted">The page couldn’t load. Check the server logs on Vercel for details.</p>
      <button onClick={reset} className="h-10 w-fit rounded-lg bg-accent px-4 font-semibold text-accent-ink">Try again</button>
    </div>
  );
}
