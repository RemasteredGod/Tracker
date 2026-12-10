"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

const select =
  "h-11 rounded-[9px] border border-edge bg-card px-3 text-[14px] font-semibold text-ink outline-none focus:border-blue sm:h-[38px]";

export function TaskFilters(props: {
  q: string;
  tag: string;
  priority: string;
  goal: string;
  hideDone: boolean;
  tags: string[];
  goals: { id: string; title: string }[];
  summary: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(props.q);
  const [, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  const set = (key: string, value: string | null) => {
    const p = new URLSearchParams(searchParams.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    startTransition(() => router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false }));
  };

  // Debounced search
  useEffect(() => {
    if (q === props.q) return;
    const t = setTimeout(() => set("q", q.trim() || null), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // "/" focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== "/" || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="order-last flex h-11 min-w-0 basis-full items-center gap-2 rounded-[10px] border border-edge bg-card px-3 text-dim focus-within:border-blue sm:h-[38px] sm:rounded-[9px] min-[900px]:order-none min-[900px]:ml-auto min-[900px]:basis-64">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={searchRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search tasks"
          placeholder="Search title or #tag"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-dim"
        />
        <kbd className="hidden rounded border border-edge px-1.5 text-[11px] font-semibold sm:inline">/</kbd>
      </label>
      <select aria-label="Filter by tag" value={props.tag} onChange={(e) => set("tag", e.target.value)} className={select}>
        <option value="">Tag</option>
        {props.tags.map((t) => (
          <option key={t} value={t}>#{t}</option>
        ))}
      </select>
      <select aria-label="Filter by priority" value={props.priority} onChange={(e) => set("priority", e.target.value)} className={select}>
        <option value="">Priority</option>
        <option value="high">High</option>
        <option value="med">Med</option>
        <option value="low">Low</option>
      </select>
      <select aria-label="Filter by goal" value={props.goal} onChange={(e) => set("goal", e.target.value)} className={`${select} max-w-40`}>
        <option value="">Goal</option>
        {props.goals.map((g) => (
          <option key={g.id} value={g.id}>{g.title}</option>
        ))}
      </select>
      <label className="flex h-11 cursor-pointer items-center gap-2 rounded-[9px] border border-edge bg-card px-3 text-[14px] font-semibold text-ink sm:h-[38px]">
        <input type="checkbox" checked={props.hideDone} onChange={(e) => set("hide", e.target.checked ? "done" : null)} className="size-4 accent-solid" />
        Hide done
      </label>
    </div>
  );
}
