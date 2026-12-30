"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import { SlideOver } from "@/components/admin/SlideOver";
import { priorityLabel } from "@/lib/priority";
import { getTicketPreview, type TicketPreview } from "@/lib/projects";
import { PROSE } from "@/lib/prose";
import { categoryLabel } from "@/lib/ticket-labels";

export type PreviewTarget = {
  id: number;
  ticket_number: string | null;
  subject: string;
  priority?: string | null;
  organization?: string | null;
  project?: string | null;
  product?: string | null;
  /** Divisi yang biasa menangani produk tiket. */
  productTeam?: string | null;
  /** "Tim Database · PIC Dina" bila sudah didistribusikan. */
  handledBy?: string | null;
};

/** Isi tiket di panel samping, supaya PM tahu tiket ini untuk tim mana tanpa meninggalkan antrean. */
export default function TicketPreviewPanel({ target, onClose }: { target: PreviewTarget | null; onClose: () => void }) {
  const [ticket, setTicket] = useState<TicketPreview | null>(null);
  const [error, setError] = useState("");
  const id = target?.id;

  useEffect(() => {
    setTicket(null);
    setError("");
    if (!id) return;
    let alive = true;
    getTicketPreview(id)
      .then((t) => alive && setTicket(t))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat tiket."));
    return () => {
      alive = false;
    };
  }, [id]);

  const facts: [string, string | null | undefined][] = target
    ? [
        ["Nomor", target.ticket_number ?? `#${target.id}`],
        ["Prioritas", priorityLabel(target.priority)],
        ["Organisasi", target.organization],
        ["Proyek", target.project],
        ["Produk", target.product ?? ticket?.inventory_item?.name],
        ["Biasanya ditangani", target.productTeam],
        ["Ditangani", target.handledBy],
        ["Kategori", ticket?.category ? categoryLabel(ticket.category) : null],
        ["Pelapor", ticket?.creator?.name],
        ["Lokasi", ticket?.location?.name],
      ]
    : [];

  return (
    <SlideOver
      wide
      open={target !== null}
      title={target?.subject ?? ""}
      onClose={onClose}
      footer={
        target && (
          <Link
            href={`/portal/tickets/${target.id}`}
            className="inline-flex min-h-11 items-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
          >
            Buka tiket lengkap
          </Link>
        )
      }
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-[var(--k-line)] bg-[var(--k-paper)] p-4 text-sm">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[13px] text-[var(--k-muted)]">{label}</dt>
              <dd className="mt-0.5 break-words font-semibold text-[var(--k-ink)]">{value}</dd>
            </div>
          ))}
      </dl>

      <h3 className="mt-6 text-base font-bold">Uraian masalah</h3>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-[var(--k-signal)]">
          {error}
        </p>
      ) : !ticket ? (
        <p className="mt-2 text-sm text-[var(--k-muted)]">Memuat isi tiket…</p>
      ) : (
        <>
          <div className={`mt-2 ${PROSE}`} dangerouslySetInnerHTML={{ __html: ticket.description_html || "<p>Tidak ada uraian.</p>" }} />
          {(ticket.attachments?.length ?? 0) > 0 && (
            <>
              <h3 className="mt-6 text-base font-bold">Lampiran</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {ticket.attachments!.map((a) => (
                  <li key={a.id} className="break-words">
                    {a.original_name}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] text-[var(--k-muted)]">Lampiran bisa dibuka di tiket lengkap.</p>
            </>
          )}
        </>
      )}
    </SlideOver>
  );
}
