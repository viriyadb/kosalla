import { Onest } from "next/font/google";

/** Font portal Kosalla (redesign "Lacak tiket"): dipasang lewat kelas pada PortalShell. */
export const onest = Onest({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-onest",
  display: "swap",
});
