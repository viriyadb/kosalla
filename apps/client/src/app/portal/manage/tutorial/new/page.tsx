"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import PageTitle from "@/components/portal/PageTitle";
import ImplementasiForm from "./ImplementasiForm";

export default function CreateArticlePage() {
  const router = useRouter();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageTitle
        title="Tulis artikel"
        subtitle="Draf → Tinjau → Terbit"
        action={
          <button
            type="button"
            onClick={() => router.push("/portal/manage/tutorial")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Kembali
          </button>
        }
      />

      <ImplementasiForm />
    </div>
  );
}
