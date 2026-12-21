import Link from "next/link";
import { formatMinutes } from "@/lib/portal-home";
import { priorityLabel } from "@/lib/priority";
import type { KbCardArticle } from "@/lib/kb-insert";

/**
 * Panel kanan detail tiket customer (SPEC 2026-12-18 §6.5): "Tentang tiket ini" + artikel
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
}: {
  productName: string | null;
  projectName: string | null;
  handlerName: string | null;
  priority: string | null;
  createdAt: string;
  firstReplyAt: string | null;
  articles: KbCardArticle[];
}) {
  const unique = articles.filter((a, i) => articles.findIndex((b) => b.id === a.id) === i);
  const firstReply = firstReplyAt
    ? `${formatMinutes(Math.max(0, Math.round((new Date(firstReplyAt).getTime() - new Date(createdAt).getTime()) / 60000)))} setelah tiket dibuat`
    : "Belum ada";

  const facts: [string, string][] = [
    ["Produk", productName || "-"],
    ...(projectName ? ([["Proyek", projectName]] as [string, string][]) : []),
    ["Ditangani", handlerName || "Menunggu engineer"],
    ["Prioritas", priorityLabel(priority)],
    ["Balasan pertama", firstReply],
  ];

  return (
    <aside className="flex flex-col gap-7">
      <section>
        <h3 className="border-b-2 border-[var(--k-ink)] pb-2 text-[15px] font-bold">Tentang tiket ini</h3>
        <dl className="mt-1">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 border-b border-[var(--k-line)] py-2.5">
              <dt className="text-[12.5px] text-[var(--k-muted)]">{label}</dt>
              <dd className="font-semibold break-words text-[var(--k-ink)]">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {unique.length > 0 && (
        <section>
          <h3 className="border-b-2 border-[var(--k-ink)] pb-2 text-[15px] font-bold">Artikel terkait</h3>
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
