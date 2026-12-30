import Link from "@/components/NavLink";

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="max-w-md w-full text-center">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-slate-900">Anda tidak punya akses ke halaman ini</h1>
        </div>

        <p className="text-slate-600 mb-8">
          Halaman ini hanya untuk peran tertentu. Kalau menurut Anda seharusnya bisa dibuka, hubungi admin Kosalla di perusahaan Anda.
        </p>

        <div className="flex gap-4">
          <Link
            href="/portal"
            className="flex-1 bg-[#0e4a4f] text-white px-4 py-2 rounded-lg hover:bg-[#0b3b3f] transition-colors"
          >
            Kembali ke Beranda
          </Link>
          <Link
            href="/portal/profile"
            className="flex-1 border border-slate-300 text-slate-900 px-4 py-2 rounded-lg hover:bg-slate-100 transition-colors"
          >
            Buka Profil
          </Link>
        </div>
      </div>
    </div>
  );
}
