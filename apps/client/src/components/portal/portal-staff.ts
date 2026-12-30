"use client";

import { createContext, useContext } from "react";

/** Peran dari kerangka portal (sudah dicek server), jadi halaman tidak perlu menunggu /auth/me lagi. */
export const PortalStaffContext = createContext(false);

export const usePortalStaff = () => useContext(PortalStaffContext);
