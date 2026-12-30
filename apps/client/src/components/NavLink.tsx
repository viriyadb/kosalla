"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { LinkPending } from "./NavProgress";

/**
 * Tautan antar halaman privat. Bawaan Next memuat duluan setiap tautan yang terlihat, dan tiap muatan
 * itu dicek sesinya di middleware: satu halaman jadi puluhan panggilan /auth/me. Di sini hanya klik
 * yang meminta halaman, jadi setiap pindah halaman dicek sesinya sekali, tepat saat itu.
 */
export default function NavLink({ children, ...rest }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const { href } = rest;
  const path = (typeof href === "string" ? href : (href.pathname ?? "")).split(/[?#]/)[0];

  return (
    <Link {...rest} prefetch={false}>
      {children}
      <LinkPending path={path} />
    </Link>
  );
}
