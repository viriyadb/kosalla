import React from "react";
import Link from "@/components/NavLink";

/** Judul halaman portal: satu-satunya h1 di halaman, dengan penjelas, aksi di kanan, dan remah roti opsional. */
export default function PageTitle({
  title,
  subtitle,
  action,
  breadcrumb,
}: {
  title: string;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  /** Butir terakhir = halaman ini, tidak pernah menjadi tautan. */
  breadcrumb?: { label: string; href?: string }[];
}) {
  const last = (breadcrumb?.length ?? 0) - 1;
  return (
    <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {breadcrumb && last >= 0 && (
          <nav aria-label="Remah roti" className="mb-2 text-sm text-[var(--k-muted)]">
            {breadcrumb.map((b, i) => (
              <React.Fragment key={`${i}-${b.label}`}>
                {i > 0 && " / "}
                {i === last ? (
                  <span aria-current="page">{b.label}</span>
                ) : b.href ? (
                  <Link href={b.href} className="font-semibold text-[var(--k-petrol)] hover:underline">
                    {b.label}
                  </Link>
                ) : (
                  <span>{b.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        <h1 className="break-words text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)] sm:text-[40px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-[620px] text-[15px] text-[var(--k-muted)]">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
