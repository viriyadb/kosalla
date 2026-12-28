import { ViriyaLogo } from "@/components/ViriyaLogo";

const DOT = "size-4 rounded-full bg-[#e8a33d] shadow-[inset_0_0_0_2px_#e8a33d]";
const TRACK = "h-[3px] overflow-hidden rounded-[2px] bg-[#2f6f74]";
const BAR = "block h-full origin-left bg-[#e8a33d]";
const CAPTION = { gridArea: "1 / 1" } as const;

/**
 * Panel petrol halaman masuk: cerita tiket dari kendala sampai selesai, berulang tiap 12 detik.
 * Animasinya CSS saja (kelas k-* di globals.css). Keadaan awal markup = keadaan selesai, jadi
 * panel tetap utuh saat animasi dimatikan lewat prefers-reduced-motion.
 * Di bawah lg panel menjadi pita atas yang pendek: pelacak dan nama perusahaan disembunyikan.
 */
export function LoginStory() {
  return (
    <section className="flex flex-col justify-between gap-5 bg-[#0e4a4f] p-5 text-white sm:px-8 lg:min-h-screen lg:w-1/2 lg:gap-8 lg:p-14">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-white px-2.5 py-1.5 [&_img]:!h-7 [&_img]:!w-auto">
          <ViriyaLogo size="sm" />
        </span>
        <div>
          <p className="text-[22px] font-extrabold leading-tight tracking-[-0.02em]">Kosalla</p>
          <p className="mt-0.5 text-[13px] font-semibold text-[#c4dadb]">Ticketing dan KMS</p>
        </div>
      </div>

      <div className="sm:max-lg:flex sm:max-lg:items-center sm:max-lg:gap-8">
        <svg
          viewBox="0 0 440 200"
          role="img"
          aria-label="Cerita tiket: customer mengalami kendala, melapor lewat tiket, engineer menerima dan mengerjakan, lalu tiket selesai."
          className="block h-auto w-full max-w-[280px] shrink-0 overflow-visible lg:max-w-[440px]"
        >
          <rect x="20" y="151" width="160" height="7" rx="3.5" fill="#2f6f74" />
          <rect x="34" y="158" width="6" height="34" rx="3" fill="#2f6f74" />
          <rect x="160" y="158" width="6" height="34" rx="3" fill="#2f6f74" />
          <rect x="260" y="151" width="160" height="7" rx="3.5" fill="#2f6f74" />
          <rect x="274" y="158" width="6" height="34" rx="3" fill="#2f6f74" />
          <rect x="400" y="158" width="6" height="34" rx="3" fill="#2f6f74" />
          <g>
            <path d="M40 150 q0 -36 26 -36 q26 0 26 36 z" fill="#e8a33d" />
            <circle cx="66" cy="92" r="18" fill="#fdf1dc" />
            <path d="M48 90 q-1 -20 18 -20 q19 0 18 20 q-8 -10 -18 -10 q-10 0 -18 10 z" fill="#06262a" />
            <circle cx="60" cy="94" r="1.9" fill="#17262a" />
            <circle cx="72" cy="94" r="1.9" fill="#17262a" />
            <path className="k-sad" d="M60 104 q6 -5 12 0" fill="none" stroke="#17262a" strokeWidth="2" strokeLinecap="round" opacity="0" />
            <path className="k-glad" d="M59 101 q7 7 14 0" fill="none" stroke="#17262a" strokeWidth="2" strokeLinecap="round" />
          </g>
          <rect x="104" y="110" width="52" height="36" rx="5" fill="#06262a" stroke="#9cc0c2" strokeWidth="2" />
          <rect x="97" y="146" width="66" height="5" rx="2.5" fill="#9cc0c2" />
          <g className="k-sad" opacity="0">
            <rect x="109" y="115" width="42" height="26" rx="3" fill="#b93a24" />
            <g className="k-fret">
              <rect x="128.5" y="119" width="3" height="11" rx="1.5" fill="#ffffff" />
              <circle cx="130" cy="135" r="2" fill="#ffffff" />
            </g>
          </g>
          <g className="k-glad">
            <rect x="109" y="115" width="42" height="26" rx="3" fill="#2f6f74" />
            <path d="M122 128 l6 6 l11 -12" fill="none" stroke="#fdf1dc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <g className="k-alert k-box" opacity="0">
            <circle cx="98" cy="58" r="13" fill="#b93a24" />
            <rect x="96.5" y="50" width="3" height="10" rx="1.5" fill="#ffffff" />
            <circle cx="98" cy="64.5" r="1.9" fill="#ffffff" />
          </g>
          <g className="k-eng">
            <path d="M348 150 q0 -36 26 -36 q26 0 26 36 z" fill="#9cc0c2" />
            <circle cx="374" cy="92" r="18" fill="#fdf1dc" />
            <path d="M356 90 q-1 -20 18 -20 q19 0 18 20 q-8 -10 -18 -10 q-10 0 -18 10 z" fill="#06262a" />
            <circle cx="368" cy="94" r="1.9" fill="#17262a" />
            <circle cx="380" cy="94" r="1.9" fill="#17262a" />
            <path d="M358 92 q0 -19 16 -19 q16 0 16 19" fill="none" stroke="#e8a33d" strokeWidth="3" strokeLinecap="round" />
            <rect x="353" y="88" width="7" height="12" rx="3.5" fill="#e8a33d" />
            <path d="M357 100 q2 10 12 9" fill="none" stroke="#e8a33d" strokeWidth="2" strokeLinecap="round" />
            <path d="M368 101 q6 5 12 0" fill="none" stroke="#17262a" strokeWidth="2" strokeLinecap="round" />
            <rect x="284" y="110" width="52" height="36" rx="5" fill="#06262a" stroke="#9cc0c2" strokeWidth="2" />
            <rect x="277" y="146" width="66" height="5" rx="2.5" fill="#9cc0c2" />
            <rect x="289" y="115" width="42" height="26" rx="3" fill="#0b3d41" />
            <rect x="294" y="121" width="22" height="3" rx="1.5" fill="#5f9599" />
            <rect x="294" y="127" width="30" height="3" rx="1.5" fill="#5f9599" />
            <rect x="294" y="133" width="16" height="3" rx="1.5" fill="#5f9599" />
          </g>
          <g className="k-gear" opacity="0">
            <g className="k-spin k-box">
              <circle cx="310" cy="78" r="11" fill="none" stroke="#e8a33d" strokeWidth="6" strokeDasharray="4.6 4.04" />
              <circle cx="310" cy="78" r="8.5" fill="#e8a33d" />
              <circle cx="310" cy="78" r="3.5" fill="#0e4a4f" />
            </g>
          </g>
          <g className="k-tix k-box" opacity="0">
            <rect x="113" y="88" width="34" height="24" rx="5" fill="#fdf1dc" />
            <rect x="119" y="95" width="16" height="3" rx="1.5" fill="#0e4a4f" />
            <rect x="119" y="102" width="22" height="3" rx="1.5" fill="#9cc0c2" />
          </g>
          <g className="k-back k-box" opacity="0">
            <rect x="293" y="88" width="34" height="24" rx="5" fill="#e8a33d" />
            <path d="M302 100 l5 5 l10 -11" fill="none" stroke="#06262a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>

        <div className="min-w-0">
          <p className="k-rise mt-4 max-w-[460px] text-[22px] font-extrabold leading-[1.15] tracking-[-0.035em] sm:max-lg:mt-0 lg:mt-7 lg:text-[40px] lg:leading-[1.06]">
            Laporkan kendala, pantau sampai selesai.
          </p>

          <div
            aria-hidden="true"
            className="mt-[30px] hidden max-w-[420px] grid-cols-[16px_1fr_16px_1fr_16px] items-center gap-y-2 text-[13px] text-[#e3eeee] lg:grid"
          >
            <span className={`k-d1 ${DOT}`} />
            <span className={TRACK}>
              <span className={`k-l1 ${BAR}`} />
            </span>
            <span className={`k-d2 ${DOT}`} />
            <span className={TRACK}>
              <span className={`k-l2 ${BAR}`} />
            </span>
            <span className={`k-d3 ${DOT}`} />
            <span className="col-start-1 col-end-3">Diterima</span>
            <span className="col-start-3 col-end-5 -ml-[26px]">Dikerjakan</span>
            <span className="col-start-5 justify-self-end">Selesai</span>
          </div>

          <div aria-hidden="true" className="mt-3 grid text-[15px] font-semibold text-[#fdf1dc] lg:mt-5">
            <span className="k-c1" style={{ ...CAPTION, opacity: 0 }}>Ada kendala di sistem</span>
            <span className="k-c2" style={{ ...CAPTION, opacity: 0 }}>Lapor lewat tiket</span>
            <span className="k-c3" style={{ ...CAPTION, opacity: 0 }}>Tiket diterima, engineer mengerjakan</span>
            <span className="k-c4" style={CAPTION}>Selesai, tiket ditutup</span>
          </div>
        </div>
      </div>

      <p className="hidden text-[13px] text-[#c4dadb] lg:block">PT Viriya</p>
    </section>
  );
}
