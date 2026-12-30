import Link from "@/components/NavLink";
import PageTitle from "@/components/portal/PageTitle";

const CARD =
  "block rounded-[14px] border border-[var(--k-line)] bg-white p-5 hover:bg-[var(--k-petrol-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";

export default function ManageHomePage() {
  return (
    <div className="max-w-[1040px]">
      <PageTitle title="Kelola" subtitle="Tulis, tinjau, dan terbitkan artikel sesuai izin Anda." />

      <div className="mt-7 grid gap-3 md:grid-cols-2">
        <Link href="/portal/manage/tutorial" className={CARD}>
          <span className="block text-lg font-bold">Pengetahuan</span>
          <span className="mt-1 block text-sm text-[var(--k-muted)]">Artikel yang dibaca customer dan dipakai Sala saat menjawab.</span>
        </Link>

        <Link href="/portal/manage/user-articles" className={CARD}>
          <span className="block text-lg font-bold">Artikel pengguna</span>
          <span className="mt-1 block text-sm text-[var(--k-muted)]">Daftar artikel beserta penulisnya.</span>
        </Link>
      </div>
    </div>
  );
}
