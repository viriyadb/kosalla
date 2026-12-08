import type { TicketFact } from "@/lib/ticket-facts";

/** Kartu ringkasan tiket: 8 fakta, 2 kolom di HP dan 4 kolom mulai md. Tanpa warna status; isian kosong abu-abu. */
export function TicketFacts({ facts }: { facts: TicketFact[] }) {
  if (facts.length === 0) return null;

  return (
    <dl
      aria-label="Ringkasan tiket"
      className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 md:grid-cols-4"
    >
      {facts.map((f) => (
        <div key={f.label} className="grid min-w-0 content-start gap-0.5">
          <dt className="text-[11px] uppercase tracking-wide text-slate-500">{f.label}</dt>
          <dd className={f.empty ? "text-sm font-normal break-words text-slate-400" : "text-sm font-semibold break-words text-slate-900"}>
            {f.value}
            {f.detail && (
              <>
                {" "}
                <span className="font-normal text-slate-600">{f.detail}</span>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
