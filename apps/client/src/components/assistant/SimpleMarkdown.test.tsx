import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import SimpleMarkdown from "./SimpleMarkdown";

afterEach(() => cleanup());

const html = (md: string) => render(<SimpleMarkdown text={md} />).container.innerHTML;

describe("SimpleMarkdown", () => {
  it("renders paragraphs, bold and inline code", () => {
    const out = html("Halo **Bapak/Ibu**.\n\nJalankan `DBA_FREE_SPACE` dulu.");

    expect(out).toContain("<p");
    expect(out).toContain("<strong>Bapak/Ibu</strong>");
    expect(out).toContain("<code");
    expect(out).toContain("DBA_FREE_SPACE</code>");
    expect(out.match(/<p/g)?.length).toBe(2);
  });

  it("renders ordered and unordered lists", () => {
    const out = html("Langkah:\n1. **Cek** pemakaian\n2. Tambah datafile\n\n- satu\n- dua");

    expect(out).toContain("<ol");
    expect(out.match(/<li/g)?.length).toBe(4);
    expect(out).toContain("<ul");
    expect(out).toContain("<strong>Cek</strong>");
  });

  it("renders fenced code blocks inside list items without breaking the list", () => {
    const out = html("1. Tambah datafile:\n   ```sql\n   ALTER TABLESPACE USERS ADD DATAFILE SIZE 2G;\n   ```\n2. Jalankan ulang");

    expect(out).toContain("<pre");
    expect(out).toContain("ALTER TABLESPACE USERS ADD DATAFILE SIZE 2G;");
    expect(out.match(/<li/g)?.length).toBe(2);
    expect(out).not.toContain("```");
  });

  it("renders headings as bold titles", () => {
    const out = html("## Pencegahan\nAktifkan pemantauan.");

    expect(out).toMatch(/<p[^>]*font-semibold[^>]*>Pencegahan<\/p>/);
  });

  it("never renders raw html", () => {
    const out = html("<img src=x onerror=alert(1)> **ok**");

    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
  });

  // Dilihat di browser 27 Des 2026: tabel 4 kolom terpotong di panel chat sempit (440px) dan
  // kolom "Tindakan" harus digeser. Tabel 3+ kolom ditandai supaya tiap baris bisa ditumpuk
  // jadi kartu "label: nilai" lewat container query (jsdom tidak menghitung CSS-nya).
  it("marks tables with 3+ columns so a narrow chat panel can stack each row as a labelled card", () => {
    const { container } = render(
      <SimpleMarkdown
        text={["| Kode | **Arti** | Tindakan `Bank` |", "| :--- | :--- | :--- |", "| **U170** | Route Not Found | Hubungi operator |"].join("\n")}
      />
    );

    const table = container.querySelector("table")!;
    expect(table.getAttribute("data-stack")).toBe("true");
    expect(table.querySelector("thead")!.className).toContain("@max-xl/chat:hidden");
    const cells = Array.from(table.querySelectorAll("tbody td"));
    expect(cells.map((td) => td.getAttribute("data-label"))).toEqual(["Kode", "Arti", "Tindakan Bank"]);
    expect(cells[0].className).toContain("@max-xl/chat:before:content-[attr(data-label)]");
    expect(cells[0].textContent).toBe("U170");
  });

  it("keeps two-column tables as plain tables in any panel width", () => {
    const { container } = render(<SimpleMarkdown text={["| Kode | Arti |", "| --- | --- |", "| U170 | Route Not Found |"].join("\n")} />);

    const table = container.querySelector("table")!;
    expect(table.getAttribute("data-stack")).toBeNull();
    expect(table.querySelector("td")!.getAttribute("data-label")).toBeNull();
    expect(table.outerHTML).not.toContain("@max-xl/chat");
  });

  it("renders markdown tables (with alignment row) as real tables", () => {
    const { container } = render(
      <SimpleMarkdown
        text={[
          "Halo, ini tabelnya:",
          "",
          "| Fitur | U171 | U173 |",
          "| :--- | :--- | :--- |",
          "| Arti | Online Authorization Exception | **Timeout** |",
          "| Tindakan | cek `PSR` | retry |",
          "",
          "Semoga membantu.",
        ].join("\n")}
      />
    );

    const table = container.querySelector("table");
    expect(table).toBeTruthy();
    expect(Array.from(table!.querySelectorAll("th")).map((th) => th.textContent)).toEqual(["Fitur", "U171", "U173"]);
    const rows = table!.querySelectorAll("tbody tr");
    expect(rows.length).toBe(2);
    expect(rows[0].querySelectorAll("td")[1].textContent).toBe("Online Authorization Exception");
    expect(rows[0].querySelector("strong")?.textContent).toBe("Timeout");
    expect(rows[1].querySelector("code")?.textContent).toBe("PSR");
    expect(container.textContent).not.toContain(":---");
    expect(container.textContent).toContain("Semoga membantu.");
  });

  it("renders italics and horizontal rules", () => {
    const { container } = render(<SimpleMarkdown text={["Kode *Alias Not Found* dan _Inactive_", "", "---", "", "Selesai"].join("\n")} />);

    expect(Array.from(container.querySelectorAll("em")).map((e) => e.textContent)).toEqual(["Alias Not Found", "Inactive"]);
    expect(container.querySelector("hr")).toBeTruthy();
    expect(container.textContent).not.toContain("---");
    expect(container.textContent).not.toContain("*");
  });

  it("a lone line with pipes stays a paragraph", () => {
    const { container } = render(<SimpleMarkdown text={"pilih A | B saja"} />);
    expect(container.querySelector("table")).toBeNull();
    expect(container.textContent).toContain("pilih A | B saja");
  });
});
