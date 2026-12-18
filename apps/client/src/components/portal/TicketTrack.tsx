import { cn } from "@/lib/utils";
import { STAGE_LABEL, type TicketStage } from "@/lib/ticket-stage";

const ORDER: TicketStage[] = ["diterima", "dikerjakan", "selesai"];

/**
 * Jalur status 3 tahap (redesign "Lacak tiket"). tone: petrol (biasa), late (lewat SLA, staf),
 * violet (tiket internal). size lg dipakai di detail tiket dengan keterangan per tahap.
 */
export default function TicketTrack({
  stage,
  tone = "petrol",
  size = "sm",
  captions,
  className,
}: {
  stage: TicketStage;
  tone?: "petrol" | "late" | "violet";
  size?: "sm" | "lg";
  captions?: (string | null | undefined)[];
  className?: string;
}) {
  const at = ORDER.indexOf(stage);
  const color = tone === "violet" ? "var(--k-violet, #6d4fc2)" : "var(--k-petrol, #0e4a4f)";
  const ring = tone === "violet" ? "var(--k-violet-2, #efeafb)" : "var(--k-petrol-2, #e3eeee)";
  const nowColor = tone === "late" ? "var(--k-signal, #b93a24)" : color;
  const nowRing = tone === "late" ? "#f8e1dc" : ring;
  const dot = size === "lg" ? 23 : 19;
  const fill = stage === "selesai" ? "66.667%" : at === 1 ? "33.333%" : "0%";

  return (
    <div
      role="img"
      aria-label={`Status: ${STAGE_LABEL[stage]}`}
      data-tone={tone}
      data-size={size}
      className={cn("relative flex min-w-0", className)}
    >
      <span
        aria-hidden
        className="absolute left-[16.667%] right-[16.667%] h-[3px] rounded bg-[var(--k-line,#dbe3e3)]"
        style={{ top: dot / 2 - 1.5 }}
      />
      <span aria-hidden className="absolute left-[16.667%] h-[3px] rounded" style={{ top: dot / 2 - 1.5, width: fill, background: color }} />
      {ORDER.map((s, i) => {
        const state = stage === "selesai" || i < at ? "done" : i === at ? "now" : "todo";
        return (
          <div
            key={s}
            data-state={state}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center",
              size === "lg" ? "text-[13.5px]" : "text-[12.5px]",
              state === "todo" && "text-[#8a999b]",
              state === "done" && "text-[var(--k-muted,#5a6b6e)]",
              state === "now" && "font-bold"
            )}
            style={state === "now" ? { color: nowColor } : undefined}
          >
            <span
              className="box-border rounded-full border-[3px] bg-white"
              style={{
                width: dot,
                height: dot,
                borderColor: state === "todo" ? "var(--k-line,#dbe3e3)" : state === "now" ? nowColor : color,
                background: state === "done" ? color : "#fff",
                boxShadow: state === "now" ? `0 0 0 5px ${nowRing}` : undefined,
              }}
            />
            <span>{STAGE_LABEL[s]}</span>
            {captions?.[i] && <span className="text-xs font-medium text-[var(--k-muted,#5a6b6e)]">{captions[i]}</span>}
          </div>
        );
      })}
    </div>
  );
}
