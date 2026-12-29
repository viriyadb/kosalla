"use client";

import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement | null): HTMLElement[] {
  return root ? Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
}

/**
 * Panel samping untuk formulir Admin. Dirender di tempat (bukan portal ke <body>) supaya huruf dan
 * warna .portal-theme ikut. Isian disimpan di halaman pemakainya, jadi tidak hilang saat panel ditutup.
 * Fokus awal di isian pertama, kecuali `initialFocusRef` diberikan (jangan diganti selama panel terbuka).
 * `footer` selalu terlihat: tempat tombol Batal/Simpan dan pesan galat simpan.
 */
export function SlideOver({
  open,
  title,
  onClose,
  children,
  footer,
  initialFocusRef,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Panel lebih lebar, untuk bacaan panjang seperti isi percakapan. */
  wide?: boolean;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // onClose biasanya fungsi baru tiap render; lewat ref supaya fokus tidak dipindah lagi saat mengetik.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (initialFocusRef?.current ?? focusables(bodyRef.current)[0] ?? panelRef.current)?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;

      const items = focusables(panelRef.current);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !panelRef.current?.contains(active);
      if (e.shiftKey && (outside || active === first || active === panelRef.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (outside || active === last)) {
        e.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  return (
    <div className="relative z-50">
      <div data-testid="slide-over-latar" aria-hidden="true" className="fixed inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`fixed inset-y-0 right-0 flex w-full flex-col bg-white shadow-xl outline-none ${wide ? "max-w-[680px]" : "max-w-[480px]"}`}
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-7">
          <h2 id={titleId} className="min-w-0 text-xl font-extrabold text-[var(--k-ink)]">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Tutup panel"
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-[var(--k-line)] text-[var(--k-ink)] transition-colors hover:bg-[var(--k-petrol-2)]"
          >
            <X className="size-5" />
          </button>
        </div>
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-3 sm:px-7">
          {children}
        </div>
        {footer ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--k-line)] px-5 py-4 sm:px-7">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
