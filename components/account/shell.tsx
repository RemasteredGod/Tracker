/** Centered card layout shared by the customer sign-up, sign-in and account pages. */
export function AccountShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-12">
      <div className="w-full max-w-md">
        <a href="/" className="mb-5 inline-flex items-center gap-2 font-black uppercase tracking-[0.04em] text-ink [font-stretch:75%]">
          <svg width="24" height="24" viewBox="0 0 30 30" aria-hidden="true">
            <rect x="1.5" y="4" width="27" height="22" rx="4" fill="currentColor" opacity=".12" />
            <rect x="1.5" y="4" width="27" height="6" rx="3" fill="#1D3FA6" />
            <path d="M7 15.5h16M7 20.5h10" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
          Yearlong
        </a>
        <div className="rounded-2xl bg-card p-7 shadow-sm ring-1 ring-edge">{children}</div>
      </div>
    </main>
  );
}

export const inputClass =
  "h-12 w-full rounded-[10px] border border-edge-2 bg-card px-3.5 text-[16px] font-medium text-ink outline-none focus:border-blue";
export const primaryButtonClass =
  "h-12 w-full rounded-[10px] bg-solid px-4 font-semibold text-solid-ink disabled:opacity-60";
