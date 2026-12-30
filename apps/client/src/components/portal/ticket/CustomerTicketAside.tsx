import type { ReactNode } from "react";
import Link from "@/components/NavLink";
import { formatMinutes } from "@/lib/portal-home";
import { priorityLabel } from "@/lib/priority";
import { SURFACE } from "@/lib/surface";
import type { KbCardArticle } from "@/lib/kb-insert";

/**
 * Panel kanan detail tiket customer (SPEC 2026-12-18 §6.5): "Tentang tiket ini", riwayat, lalu artikel
 * KB yang disisipkan engineer di percakapan. Customer tidak melihat SLA.
 */
export default function CustomerTicketAside({
  productName,
  projectName,
  handlerName,
  priority,
  createdAt,
  firstReplyAt,
  articles,
  history,
}: {
  productName: string | null;
  projectName: string | null;
  handlerName: string | null;
  priority: string | null;
  createdAt: string;
  firstReplyAt: string | null;
  articles: KbCardArticle[];
  history?: ReactNode;
}) {
  const unique = articles.filter((a, i) => articles.findIndex((b) => b.id === a.id) === i);
  const firstReply = firstReplyAt
    ? `${formatMinutes(Math.max(0, Math.floor((new Date(firstReplyAt).getTime() - new Date(createdAt).getTime()) / 60000)))} setelah tiket dibuat`
    : "Belum ada";

  const facts: [string, string][] = [
    ["Produk", productName || "-"],
    ...(projectName ? ([["Proyek", projectName]] as [string, string][]) : []),
    ["Ditangani", handlerName || "Menunggu engineer"],
    ["Prioritas", priorityLabel(priority)],
    ["Balasan pertama", firstReply],
  ];

  return (
    <aside className="flex flex-col gap-5">
      <section className={`${SURFACE} px-5 py-4`}>
        <h2 className="border-b border-[var(--k-line)] pb-3 text-base font-bold">Tentang tiket ini</h2>
        <dl className="mt-1">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 border-b border-[var(--k-line)] py-2.5 last:border-b-0 last:pb-0">
              <dt className="text-[13px] text-[var(--k-muted)]">{label}</dt>
              <dd className="font-semibold break-words text-[var(--k-ink)]">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {history}
      {unique.length > 0 && (
        <section className={`${SURFACE} px-5 py-4`}>
          <h2 className="border-b border-[var(--k-line)] pb-3 text-base font-bold">Artikel terkait</h2>
          <div className="mt-3 flex flex-col gap-3 font-semibold leading-snug text-[var(--k-petrol)]">
            {unique.map((a) => (
              <Link key={a.id} href={`/portal/tutorial/${a.slug}`} className="hover:underline">
                {a.title}
              </Link>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}
