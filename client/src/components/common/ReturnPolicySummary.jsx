import { RotateCcw, CheckCircle2, XCircle, ShieldCheck } from 'lucide-react';
import { STATUTORY_CONSUMER_NOTE } from '../../utils/returnPolicy';

function PolicyStatusRow({ label, available }) {
  return (
    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-white/[0.025] border border-white/[0.06]">
      <span className="text-xs font-mono uppercase tracking-wider text-[#B5B5B5]">
        {label}
      </span>
      <span
        className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
          available
            ? 'text-emerald-400 bg-emerald-950/35 border-emerald-800/50'
            : 'text-[#8C8C8C] bg-white/[0.03] border-white/[0.08]'
        }`}
      >
        {available ? (
          <CheckCircle2 className="w-3 h-3 shrink-0" />
        ) : (
          <XCircle className="w-3 h-3 shrink-0" />
        )}
        <span>{available ? 'Available' : 'Not Available'}</span>
      </span>
    </div>
  );
}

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
    <div className="p-4 sm:p-5 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-3.5">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <RotateCcw className="w-4 h-4 text-[#E11D2E] shrink-0" />
          <h2 className="font-heading text-sm sm:text-base uppercase tracking-wider font-bold text-[#F5F4F2]">
            Return &amp; Replacement
          </h2>
        </div>
        <span className="text-[10px] font-mono uppercase tracking-widest text-[#8C8C8C]">
          Product Policy
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {rows.map((r) => (
          <PolicyStatusRow key={r.label} label={r.label} available={r.available} />
        ))}
      </div>

      {details && (
        <div className="p-3 rounded-lg bg-[#0F0F0F]/70 border border-white/[0.06] space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#E11D2E] font-bold block">
            Additional Policy Details
          </span>
          <p className="text-xs text-[#CCCCCC] font-body leading-relaxed whitespace-pre-line">
            {details}
          </p>
        </div>
      )}

      {showStatutoryNote && (
        <div className="flex items-start gap-2 text-[11px] text-[#7A7A7A] font-body leading-relaxed">
          <ShieldCheck className="w-3.5 h-3.5 text-[#E11D2E] shrink-0 mt-0.5" />
          <span>{STATUTORY_CONSUMER_NOTE}</span>
        </div>
      )}
    </div>
  );
}
