import type { TicketFact } from "@/lib/ticket-facts";

/**
 * Baris ringkasan tiket (fitur 1): 8 fakta tanpa kotak, dibatasi garis atas dan bawah.
 * 2 kolom di HP dan 4 kolom mulai md. Tanpa warna status; isian kosong abu-abu.
 */
export function TicketFacts({ facts, onWorkHours }: { facts: TicketFact[]; onWorkHours?: () => void }) {
  if (facts.length === 0) return null;

  return (
    <dl aria-label="Ringkasan tiket" className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[var(--k-line)] pt-4 first:border-t-0 first:pt-0 md:grid-cols-4">
      {facts.map((f) => (
        <div key={f.label} className="grid min-w-0 content-start gap-0.5">
          <dt className="text-[13px] text-[var(--k-muted)]">{f.label}</dt>
          <dd className={f.empty ? "text-sm font-normal break-words text-[var(--k-muted)]" : "text-sm font-semibold break-words text-[var(--k-ink)]"}>
            {f.value}
            {f.detail && (
              <>
                {" "}
                <span className="font-normal text-[var(--k-muted)]">{f.detail}</span>
              </>
            )}
          </dd>
          {f.note && (
            <dd className="text-xs break-words text-[var(--k-muted)]">
              {f.note}
              {f.action && onWorkHours && (
                <>
                  {" "}
                  <button type="button" onClick={onWorkHours} className="inline-flex min-h-11 items-center font-semibold text-[var(--k-petrol)] hover:underline">
                    {f.action === "isi" ? "Isi jam pengerjaan" : "Ubah"}
                  </button>
                </>
              )}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
