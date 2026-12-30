import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("@/lib/contracts", () => ({ getContractAttention: vi.fn() }));

import { getContractAttention } from "@/lib/contracts";
import ContractAttentionTile from "./ContractAttentionTile";

afterEach(() => cleanup());

describe("ContractAttentionTile", () => {
  it("shows the total and links to Contracts", async () => {
    vi.mocked(getContractAttention).mockResolvedValue({ rows: [], counts: { expired: 1, soon: 2, reminder: 0, total: 3 } });
    render(<ContractAttentionTile />);

    await waitFor(() => expect(screen.getByText(/kontrak perlu ditindaklanjuti/)).toBeTruthy());
    expect(screen.getByRole("link").getAttribute("href")).toBe("/admin/contracts");
    expect(screen.getByText(/Sudah habis 1/)).toBeTruthy();
    expect(screen.getByText("Buka Kontrak")).toBeTruthy();
    expect(screen.queryByText(/Contracts/)).toBeNull();
  });

  it("stays hidden when nothing needs attention", async () => {
    vi.mocked(getContractAttention).mockResolvedValue({ rows: [], counts: { expired: 0, soon: 0, reminder: 0, total: 0 } });
    const { container } = render(<ContractAttentionTile />);

    await waitFor(() => expect(getContractAttention).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
