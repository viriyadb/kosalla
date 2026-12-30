"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import { TrendingUp } from "lucide-react";
import { SURFACE } from "@/lib/surface";
import { approx, listAiTopics, type TopicRow } from "@/lib/ai-topics";

/**
 * Kartu "3 topik teratas minggu ini" di dashboard staf/Admin (G4 fitur 25).
 * Tidak dirender bila fitur mati (403), tidak berhak, atau belum ada rekap.
 */
export default function TopTopicsCard({ href }: { href: string }) {
  const [topics, setTopics] = useState<TopicRow[]>([]);

  useEffect(() => {
    let alive = true;
    listAiTopics(3)
      .then((r) => alive && setTopics(r.topics))
      .catch(() => alive && setTopics([]));
    return () => {
      alive = false;
    };
  }, []);

  if (topics.length === 0) return null;

  return (
    <div className={`${SURFACE} p-5`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <TrendingUp className="size-4 text-violet-600" />
          3 topik teratas minggu ini
        </h3>
        <Link href={href} className="text-xs font-semibold text-teal-700 hover:underline">
          Lihat semua
        </Link>
      </div>
      <ol className="space-y-2">
        {topics.map((t, i) => (
          <li key={t.id} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-slate-800">
              <span className="mr-2 text-slate-400">{i + 1}.</span>
              {t.label}
              {t.product && <span className="ml-1 text-xs text-slate-500">· {t.product.name}</span>}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-slate-500">{approx(t.approx_count)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
