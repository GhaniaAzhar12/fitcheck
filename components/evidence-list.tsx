import { Badge } from "@/components/ui/badge";
import type { Evidence } from "@/lib/agent/evidence";
import { cn } from "@/lib/utils";

const STATUS = {
  met: { icon: "✅", label: "Met" },
  partial: { icon: "⚠️", label: "Partial" },
  gap: { icon: "❌", label: "Gap" },
} as const;

/** One row per requirement: status, proof and where the proof came from. */
export function EvidenceList({
  evidence,
  className,
}: {
  evidence: Evidence[];
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-col divide-y", className)}>
      {evidence.map((e) => (
        <li key={`${e.kind}-${e.requirement}`} className="flex gap-3 py-3">
          <span aria-hidden className="pt-0.5">
            {STATUS[e.status].icon}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-sm font-medium">
              <span className="sr-only">{STATUS[e.status].label}: </span>
              {e.requirement}
              {e.kind === "niceToHave" ? (
                <Badge variant="outline" className="ml-2 align-middle">
                  nice to have
                </Badge>
              ) : null}
            </p>
            {e.proof ? (
              <p className="text-sm text-muted-foreground">{e.proof}</p>
            ) : null}
            {e.source.ref ? (
              <p className="break-all font-mono text-xs text-muted-foreground">
                {e.source.type === "cv" ? "CV · " : ""}
                {e.source.ref}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
