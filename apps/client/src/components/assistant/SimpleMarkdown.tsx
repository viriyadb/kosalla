"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * Perender Markdown kecil untuk jawaban AI (G4): paragraf, judul, **tebal**, *miring*,
 * `kode`, daftar bernomor/berpoin, blok ```kode``` (juga di dalam butir daftar),
 * tabel | a | b |, dan garis ---.
 * Aman: tidak pernah memakai HTML mentah; semua teks dirender sebagai teks React.
 */

type Item = { lines: string[]; code: string[] };
type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "code"; code: string }
  | { kind: "ol" | "ul"; items: Item[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "hr" };

const FENCE = /^\s*```/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;
const OL = /^\s*\d+[.)]\s+(.*)$/;
const UL = /^\s*[-*•]\s+(.*)$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

function readFence(lines: string[], start: number): [string, number] {
  const indent = (lines[start].match(/^\s*/) ?? [""])[0].length;
  const body: string[] = [];
  let i = start + 1;
  while (i < lines.length && !FENCE.test(lines[i])) {
    body.push(lines[i].slice(Math.min(indent, (lines[i].match(/^\s*/) ?? [""])[0].length)));
    i++;
  }
  return [body.join("\n"), i + 1];
}

function parse(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] | null = null;
  let list: Extract<Block, { kind: "ol" | "ul" }> | null = null;

  const closePara = () => {
    if (para?.length) blocks.push({ kind: "p", lines: para });
    para = null;
  };
  const closeList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (let i = 0; i < lines.length; ) {
    const line = lines[i];

    if (FENCE.test(line)) {
      const [code, next] = readFence(lines, i);
      const indented = /^\s+```/.test(line);
      if (list && indented) {
        list.items[list.items.length - 1].code.push(code);
      } else {
        closePara();
        closeList();
        blocks.push({ kind: "code", code });
      }
      i = next;
      continue;
    }

    // Tabel: baris | a | b | diikuti baris pemisah | --- | :--- |.
    if (TABLE_ROW.test(line) && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      closePara();
      closeList();
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i])) {
        rows.push(cells(lines[i]));
        i++;
      }
      blocks.push({ kind: "table", head, rows });
      continue;
    }

    if (HR.test(line)) {
      closePara();
      closeList();
      blocks.push({ kind: "hr" });
      i++;
      continue;
    }

    const ol = line.match(OL);
    const ul = ol ? null : line.match(UL);
    if (ol || ul) {
      const kind = ol ? "ol" : "ul";
      closePara();
      if (!list || list.kind !== kind) {
        closeList();
        list = { kind, items: [] };
      }
      list.items.push({ lines: [(ol ?? ul)![1]], code: [] });
      i++;
      continue;
    }

    if (line.trim() === "") {
      closePara();
      // Daftar tetap terbuka bila baris berisi berikutnya masih butir/lanjutan daftar.
      const next = lines.slice(i + 1).find((l) => l.trim() !== "");
      if (list && !(next && (OL.test(next) || UL.test(next) || /^\s+\S/.test(next)))) closeList();
      i++;
      continue;
    }

    if (list && /^\s+\S/.test(line)) {
      list.items[list.items.length - 1].lines.push(line.trim());
      i++;
      continue;
    }

    const h = line.match(HEADING);
    if (h) {
      closePara();
      closeList();
      blocks.push({ kind: "h", text: h[1] });
      i++;
      continue;
    }

    closeList();
    para = para ?? [];
    para.push(line);
    i++;
  }
  closePara();
  closeList();
  return blocks;
}

function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*?\*|(?<![\p{L}\p{N}])_[^_\s][^_]*?_(?![\p{L}\p{N}]))/gu;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    out.push(
      tok.startsWith("`") ? (
        <code key={m.index} className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>
      ) : tok.startsWith("**") ? (
        <strong key={m.index}>{tok.slice(2, -2)}</strong>
      ) : (
        <em key={m.index}>{tok.slice(1, -1)}</em>
      )
    );
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Teks judul kolom tanpa tanda Markdown, untuk label kartu di panel sempit. */
const plainLabel = (text: string) => text.replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();

const withBreaks = (lines: string[]) =>
  lines.map((l, i) => (
    <React.Fragment key={i}>
      {i > 0 && <br />}
      {inline(l)}
    </React.Fragment>
  ));

const CodeBlock = ({ code }: { code: string }) => (
  <pre className="my-1.5 overflow-x-auto rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs leading-relaxed text-slate-100">
    <code>{code}</code>
  </pre>
);

export default function SimpleMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("space-y-2 break-words", className)}>
      {parse(text).map((b, i) => {
        if (b.kind === "p") return <p key={i}>{withBreaks(b.lines)}</p>;
        if (b.kind === "h") return <p key={i} className="font-semibold">{inline(b.text)}</p>;
        if (b.kind === "code") return <CodeBlock key={i} code={b.code} />;
        if (b.kind === "hr") return <hr key={i} className="border-slate-300" />;
        if (b.kind === "table") {
          // Panel chat sempit (<36rem): tabel 3+ kolom tidak muat, jadi tiap baris ditumpuk
          // menjadi kartu "label kolom + nilai". Berlaku hanya di dalam @container/chat.
          const stack = b.head.length >= 3;
          const labels = b.head.map(plainLabel);
          return (
            <div key={i} className="overflow-x-auto">
              <table
                data-stack={stack ? "true" : undefined}
                className={cn("w-full border-collapse text-left text-xs", stack && "@max-xl/chat:block")}
              >
                <thead className={cn(stack && "@max-xl/chat:hidden")}>
                  <tr>
                    {b.head.map((c, j) => (
                      <th key={j} className="border border-slate-300 bg-slate-200/60 px-2 py-1 font-semibold">
                        {inline(c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className={cn(stack && "@max-xl/chat:block @max-xl/chat:space-y-2")}>
                  {b.rows.map((r, j) => (
                    <tr
                      key={j}
                      className={cn(
                        stack &&
                          "@max-xl/chat:block @max-xl/chat:rounded-lg @max-xl/chat:border @max-xl/chat:border-slate-300 @max-xl/chat:bg-white/60 @max-xl/chat:px-2.5 @max-xl/chat:py-1.5"
                      )}
                    >
                      {b.head.map((_, k) => (
                        <td
                          key={k}
                          data-label={stack ? labels[k] : undefined}
                          className={cn(
                            "border border-slate-300 bg-white/60 px-2 py-1 align-top",
                            stack &&
                              "@max-xl/chat:block @max-xl/chat:border-0 @max-xl/chat:bg-transparent @max-xl/chat:px-0 @max-xl/chat:py-1 @max-xl/chat:before:block @max-xl/chat:before:text-[0.68rem] @max-xl/chat:before:font-semibold @max-xl/chat:before:uppercase @max-xl/chat:before:tracking-wide @max-xl/chat:before:text-slate-500 @max-xl/chat:before:content-[attr(data-label)]"
                          )}
                        >
                          {inline(r[k] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        const List = b.kind === "ol" ? "ol" : "ul";
        return (
          <List key={i} className={cn("space-y-1 pl-5", b.kind === "ol" ? "list-decimal" : "list-disc")}>
            {b.items.map((it, j) => (
              <li key={j}>
                {withBreaks(it.lines)}
                {it.code.map((c, k) => (
                  <CodeBlock key={k} code={c} />
                ))}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
