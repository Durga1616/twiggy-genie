'use client';

import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, ShieldAlert, Wrench, AlertCircle } from 'lucide-react';
import type { ToolTraceEntry } from '@/lib/types';

export function ToolCallCard({ entry }: { entry: ToolTraceEntry }) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className={`rounded-lg border text-xs transition ${
        entry.blocked_by_guardrail
          ? 'border-red-200 bg-red-50/70 text-red-900'
          : entry.ok
            ? 'border-stone-200 bg-stone-50 text-stone-700'
            : 'border-amber-200 bg-amber-50/70 text-amber-900'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {entry.blocked_by_guardrail ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-600" />
          ) : entry.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          )}
          <Wrench className="h-3 w-3 shrink-0 opacity-60" />
          <span className="truncate font-mono font-semibold">{entry.tool}</span>
          {entry.blocked_by_guardrail && (
            <span className="rounded bg-red-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-800">
              Guardrail Blocked
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0 opacity-70">
          <span>{entry.duration_ms}ms</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </button>

      {open && (
        <div className="border-t border-black/5 px-2.5 py-2 space-y-1.5 font-mono text-[11px]">
          <div>
            <div className="mb-0.5 font-sans text-[10px] font-semibold uppercase tracking-wider opacity-60">
              Arguments
            </div>
            <pre className="max-h-32 overflow-auto rounded bg-white/80 p-1.5 text-stone-800">
              {JSON.stringify(entry.args, null, 2)}
            </pre>
          </div>
          <div>
            <div className="mb-0.5 font-sans text-[10px] font-semibold uppercase tracking-wider opacity-60">
              Output
            </div>
            <pre className="max-h-48 overflow-auto rounded bg-white/80 p-1.5 text-stone-800">
              {JSON.stringify(entry.result, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
