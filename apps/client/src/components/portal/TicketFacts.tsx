import { Gauge } from "lucide-react";
import type { TicketFact } from "@/lib/ticket-facts";

/**
 * Kartu ringkasan tiket (fitur 1): gaya sama dengan kartu Basic Information di
 * detail tiket (kartu putih berjudul, tiap fakta dalam kotak bergaris).
 * 8 fakta, 2 kolom di HP dan 4 kolom mulai md. Tanpa warna status; isian kosong abu-abu.
 */
export function TicketFacts({ facts, onWorkHours }: { facts: TicketFact[]; onWorkHours?: () => void }) {
  if (facts.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-600">
          <Gauge className="size-4" aria-hidden />
        </div>
        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600">Ringkasan</h3>
      </div>
      <dl aria-label="Ringkasan tiket" className="grid grid-cols-2 gap-3 p-5 md:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="grid min-w-0 content-start gap-1.5 rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">{f.label}</dt>
            <dd className={f.empty ? "text-sm font-normal break-words text-slate-400" : "text-sm font-semibold break-words text-slate-900"}>
              {f.value}
              {f.detail && (
                <>
                  {" "}
                  <span className="font-normal text-slate-500">{f.detail}</span>
                </>
              )}
            </dd>
            {f.note && (
              <dd className="text-xs break-words text-slate-500">
                {f.note}
                {f.action && onWorkHours && (
                  <>
                    {" "}
                    <button type="button" onClick={onWorkHours} className="font-semibold text-teal-700 hover:underline">
                      {f.action === "isi" ? "Isi jam pengerjaan" : "Ubah"}
                    </button>
                  </>
                )}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}
