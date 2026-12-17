import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const updateMasterProduct = vi.fn().mockResolvedValue({});
vi.mock("@/lib/inventory-items", () => ({
  getMasterProducts: vi.fn().mockResolvedValue({
    data: [{ id: 7, name: "SATI", product_type: "software", is_active: true, is_internal_product: false }],
  }),
  createMasterProduct: vi.fn(),
  updateMasterProduct: (...a: unknown[]) => updateMasterProduct(...a),
  deleteMasterProduct: vi.fn(),
}));
vi.mock("@/lib/organization-teams", () => ({ getTeamGroups: vi.fn().mockResolvedValue([]) }));

import MasterProductsPage from "./page";

describe("Master Products: produk internal Viriya", () => {
  beforeEach(() => updateMasterProduct.mockClear());

  it("mencentang 'Produk internal Viriya' menyimpan is_internal_product", async () => {
    render(<MasterProductsPage />);
    const box = await screen.findByRole("checkbox", { name: /produk internal viriya/i });
    expect((box as HTMLInputElement).checked).toBe(false);

    fireEvent.click(box);

    await waitFor(() => expect(updateMasterProduct).toHaveBeenCalledWith(7, { is_internal_product: true }));
  });
});
