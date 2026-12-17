"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * Perender Markdown kecil untuk jawaban AI (G4): paragraf, judul, **tebal**,
 * `kode`, daftar bernomor/berpoin, dan blok ```kode``` (juga di dalam butir daftar).
 * Aman: tidak pernah memakai HTML mentah; semua teks dirender sebagai teks React.
 */

type Item = { lines: string[]; code: string[] };
type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "code"; code: string }
  | { kind: "ol" | "ul"; items: Item[] };

const FENCE = /^\s*```/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;
const OL = /^\s*\d+[.)]\s+(.*)$/;
const UL = /^\s*[-*•]\s+(.*)$/;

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
  const re = /(`[^`]+`|\*\*[^*]+\*\*)/g;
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
      ) : (
        <strong key={m.index}>{tok.slice(2, -2)}</strong>
      )
    );
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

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
