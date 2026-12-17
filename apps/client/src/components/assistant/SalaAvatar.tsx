"use client";

import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Wajah Sala, Asisten AI Kosalla: kepala bulat teal dengan tunas dua daun warna logo
 * Viriya. Mata berkedip dan melirik mengikuti kursor; `thinking` = tunas "tumbuh"
 * saat Sala menyiapkan jawaban. Animasi di globals.css (berhenti bila kurangi gerakan).
 */
export default function SalaAvatar({ size = 32, thinking = false, className }: { size?: number; thinking?: boolean; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const glow = useId().replace(/:/g, "");

  useEffect(() => {
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const svg = ref.current;
        if (!svg) return;
        const r = svg.getBoundingClientRect();
        const dx = Math.max(-2, Math.min(2, (e.clientX - (r.left + r.width / 2)) / 80));
        svg.style.setProperty("--sala-look", `${dx}px`);
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <svg
      ref={ref}
      width={size}
      height={size * 1.05}
      viewBox="0 0 40 42"
      aria-hidden="true"
      className={cn("shrink-0 overflow-visible", thinking && "sala-thinking", className)}
    >
      <g className="sala-sprout">
        <path d="M20 13 V6" stroke="#0b5f58" strokeWidth="2" strokeLinecap="round" />
        <path className="sala-leaf" d="M20 8 C14 8 11 4 11 1 C16 1 20 4 20 8z" fill="#7cc243" />
        <path className="sala-leaf" d="M20 8 C25 7 28 3 28 0 C23 0 20 3 20 8z" fill="#f2a33a" />
      </g>
      <defs>
        <radialGradient id={glow} cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#5eead4" stopOpacity=".9" />
          <stop offset=".6" stopColor="#0d9488" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="26" r="15" fill="#0d9488" />
      <circle cx="20" cy="26" r="15" fill={`url(#${glow})`} />
      <g className="sala-look">
        <ellipse className="sala-eye" cx="14.5" cy="25" rx="2.4" ry="3.2" fill="#fff" />
        <ellipse className="sala-eye" cx="25.5" cy="25" rx="2.4" ry="3.2" fill="#fff" />
      </g>
      <path d="M16.5 31q3.5 2.5 7 0" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}
