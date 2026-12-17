import { Building2 } from "lucide-react";

/** Penanda di detail tiket: tiket internal staf Viriya ke tim tujuan (RND). */
export default function InternalTicketNotice({ teamName }: { teamName: string | null }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
      <Building2 className="mt-0.5 size-4 text-violet-700" aria-hidden />
      <div>
        <p className="text-sm font-semibold text-violet-800">Tiket internal</p>
        <p className="text-xs text-violet-700">
          {teamName
            ? `Ditangani tim ${teamName}. Tidak terlihat oleh customer.`
            : "Ditangani tim tujuan internal. Tidak terlihat oleh customer."}
        </p>
      </div>
    </div>
  );
}
