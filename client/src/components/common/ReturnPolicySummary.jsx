import { RotateCcw } from 'lucide-react';
import { STATUTORY_CONSUMER_NOTE } from '../../utils/returnPolicy';

/**
 * Reusable Return & Replacement Policy viewer.
 * Used across Product Detail, Checkout, Customer Orders, and Admin Orders.
 */
export default function ReturnPolicySummary({
  policy,
  variant = 'full', // 'full' | 'compact' | 'inline'
  historicalMissingText = 'Policy snapshot not recorded for this historical order.',
  showStatutoryNote = true
}) {
  if (!policy) {
    return (
      <div className="p-2.5 bg-white/[0.02] border border-white/[0.06] rounded text-[11px] font-mono text-[#8C8C8C]">
        {historicalMissingText}
      </div>
    );
  }

  const rows = [
    { label: 'Return', available: Boolean(policy.returnAvailable) },
    { label: 'Refund', available: Boolean(policy.refundAvailable) },
    { label: 'Replacement', available: Boolean(policy.replacementAvailable) }
  ];
  const details = typeof policy.additionalDetails === 'string' ? policy.additionalDetails.trim() : '';

  if (variant === 'inline') {
    return (
      <div className="mt-1.5 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
          {rows.map((r) => (
            <span
              key={r.label}
              className={`px-1.5 py-0.5 border uppercase tracking-wider ${
                r.available
                  ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-400'
                  : 'bg-[#161616] border-[#262626] text-[#8C8C8C]'
              }`}
            >
              {r.label}: {r.available ? 'Available' : 'Not Available'}
            </span>
          ))}
        </div>
        {details && (
          <p className="text-[11px] font-body text-[#9CA3AF] leading-relaxed">
            Policy Note: {details}
          </p>
        )}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className="p-3 rounded-lg bg-white/[0.025] border border-white/[0.07] space-y-2">
        <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-1.5 text-[10px] font-mono">
          {rows.map((r) => (
            <div
              key={r.label}
              className={`flex items-center justify-between gap-1 px-2 py-1 rounded border ${
                r.available
                  ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-400'
                  : 'bg-[#141414] border-[#262626] text-[#8C8C8C]'
              }`}
            >
              <span className="uppercase">{r.label}</span>
              <span className="font-bold">{r.available ? 'Yes' : 'No'}</span>
            </div>
          ))}
        </div>
        {details && (
          <p className="text-[11px] font-body text-[#A3A3A3] leading-relaxed">
            {details}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="pt-3.5 border-t border-white/[0.06] space-y-2 text-xs font-body">
      <div className="flex items-center gap-1.5 text-[#D4D4D4] font-medium">
        <RotateCcw className="w-3.5 h-3.5 text-[#8C8C8C] shrink-0" />
        <h2>Return &amp; Replacement</h2>
      </div>

      <dl className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline gap-4">
            <dt className="w-24 shrink-0 text-[#8C8C8C]">{r.label}:</dt>
            <dd className={r.available ? 'text-[#E5E5E5] font-medium' : 'text-[#8C8C8C]'}>
              {r.available ? 'Available' : 'Not Available'}
            </dd>
          </div>
        ))}
      </dl>

      {details && (
        <p className="text-xs text-[#8C8C8C] leading-relaxed whitespace-pre-line">
          {details}
        </p>
      )}

      {showStatutoryNote && (
        <p className="text-[11px] text-[#666666] leading-relaxed">
          {STATUTORY_CONSUMER_NOTE}
        </p>
      )}
    </div>
  );
}
