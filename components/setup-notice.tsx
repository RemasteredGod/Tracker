import { IconAlert } from "@/components/icons";

export function SetupNotice({ message }: { message: string }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-20 text-sm">
      <div className="flex items-start gap-2.5 rounded-[10px] border border-warn/30 bg-warn/8 px-4 py-3 text-warn-ink">
        <IconAlert className="mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-muted">
        <li>Create a Supabase project.</li>
        <li>Open <span className="font-mono text-ink">SQL Editor</span> and run <span className="font-mono text-ink">supabase/schema.sql</span> (optionally <span className="font-mono text-ink">seed.sql</span>).</li>
        <li>Copy the project URL and service role key into <span className="font-mono text-ink">.env.local</span> (and Vercel env vars).</li>
        <li>Restart the dev server.</li>
      </ol>
    </div>
  );
}
