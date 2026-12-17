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
});
