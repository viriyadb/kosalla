import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { LoginStory } from "./login-story";

vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));

afterEach(() => cleanup());

describe("LoginStory", () => {
  it("menjelaskan gambar cerita untuk pembaca layar", () => {
    render(<LoginStory />);

    expect(
      screen.getByRole("img", {
        name: "Cerita tiket: customer mengalami kendala, melapor lewat tiket, engineer menerima dan mengerjakan, lalu tiket selesai.",
      })
    ).toBeTruthy();
  });

  it("memuat keempat keterangan di pembungkus yang disembunyikan dari pembaca layar", () => {
    render(<LoginStory />);

    const captions = [
      "Ada kendala di sistem",
      "Lapor lewat tiket",
      "Tiket diterima, engineer mengerjakan",
      "Selesai, tiket ditutup",
    ].map((text) => screen.getByText(text));
    const wrapper = captions[0].parentElement as HTMLElement;
    expect(wrapper.getAttribute("aria-hidden")).toBe("true");
    for (const c of captions) expect(c.parentElement).toBe(wrapper);
  });

  it("tanpa animasi, keadaan awal markup = keadaan selesai", () => {
    const { container } = render(<LoginStory />);

    for (const hidden of ["k-c1", "k-c2", "k-c3"]) {
      expect((container.querySelector(`.${hidden}`) as HTMLElement).style.opacity).toBe("0");
    }
    expect((container.querySelector(".k-c4") as HTMLElement).style.opacity).toBe("");
    for (const hidden of ["k-sad", "k-alert", "k-gear", "k-tix", "k-back"]) {
      container.querySelectorAll(`.${hidden}`).forEach((el) => expect(el.getAttribute("opacity")).toBe("0"));
    }
    container.querySelectorAll(".k-glad, .k-eng").forEach((el) => expect(el.getAttribute("opacity")).toBeNull());
  });

  it("menampilkan merek, kalimat utama, dan tiga label pelacak", () => {
    render(<LoginStory />);

    for (const text of ["Kosalla", "Laporkan kendala, pantau sampai selesai.", "Diterima", "Dikerjakan", "Selesai"]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
});
