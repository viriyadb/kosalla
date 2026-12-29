import { RotateCcw } from "lucide-react";

/** Tombol pengembali semua filter; tampil hanya saat ada filter yang dipakai. */
export default function ResetFilterButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--k-petrol)] bg-[var(--k-petrol-2)] px-4 text-sm font-semibold text-[var(--k-petrol)] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]"
    >
      <RotateCcw aria-hidden className="size-4" />
      Reset filter
    </button>
  );
}
