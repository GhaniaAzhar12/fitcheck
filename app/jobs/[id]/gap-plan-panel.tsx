"use client";

import { useActionState, useEffect, useState } from "react";

import { CopyButton } from "@/components/copy-button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { aiFormFields, loadAiSettings } from "@/lib/ai-settings";
import type { SavedGapPlan } from "@/lib/gap-plan";

import { type GapPlanState, prepareGapPlan } from "./tailor-actions";
import { Unverified } from "./unverified-numbers";

export function GapPlanPanel({
  analysisId,
  saved,
}: {
  analysisId: string;
  /** A plan written before, so a reload costs no model call. */
  saved: SavedGapPlan | null;
}) {
  const [state, formAction, pending] = useActionState<GapPlanState, FormData>(
    prepareGapPlan,
    saved ? { result: saved } : {},
  );
  // The model choice saved in setup (key stays in this browser).
  const [aiFields, setAiFields] = useState<Record<string, string>>({});
  useEffect(() => setAiFields(aiFormFields(loadAiSettings())), []);

  const plan = state.result;
  const gaps = plan?.gaps ?? [];
  const hours = gaps.reduce((sum, g) => sum + (g.project?.hours ?? 0), 0);
  const sheet = gaps
    .map((g) =>
      [
        `${g.requirement} (${g.kind === "mustHave" ? "must have" : "nice to have"}, ${g.status})`,
        g.project
          ? `Project: ${g.project.title} (about ${g.project.hours} h)\n${g.project.steps.map((s, i) => `  ${i + 1}. ${s}`).join("\n")}`
          : null,
        `Say now: ${g.sayNow}`,
        g.addOnceDone ? `Add to your CV once done: ${g.addOnceDone}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="analysisId" value={analysisId} />
        {Object.entries(aiFields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Button
          type="submit"
          variant={plan ? "outline" : "default"}
          disabled={pending}
        >
          {pending
            ? "Planning…"
            : plan
              ? "Regenerate"
              : "Plan how to close them"}
        </Button>
        {pending ? (
          <p aria-live="polite" className="text-sm text-muted-foreground">
            One small project per gap. Usually 5–30 seconds.
          </p>
        ) : null}
      </form>

      {state.error && !pending ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      {plan && !gaps.length ? (
        <p className="text-sm text-muted-foreground">
          No gaps to close: every must-have is proven.
        </p>
      ) : null}

      {gaps.length ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {gaps.length} {gaps.length === 1 ? "gap" : "gaps"}
              {hours ? ` · about ${hours} hours of projects` : ""}
            </p>
            <CopyButton text={sheet} label="Copy plan" />
          </div>

          <Accordion className="rounded-lg border px-3">
            {gaps.map((g, i) => (
              <AccordionItem key={g.requirement} value={i}>
                <AccordionTrigger className="gap-3">
                  <span className="flex flex-1 flex-col gap-1.5 text-left sm:flex-row sm:items-start sm:gap-2">
                    <span className="flex-1">{g.requirement}</span>
                    <span className="flex shrink-0 gap-1.5">
                      <Badge
                        variant={
                          g.kind === "mustHave" ? "secondary" : "outline"
                        }
                      >
                        {g.kind === "mustHave" ? "must have" : "nice to have"}
                      </Badge>
                      <Badge variant="outline">{g.status}</Badge>
                    </span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="flex flex-col gap-4">
                  {g.project ? (
                    <div className="flex flex-col gap-2">
                      <p className="font-medium">
                        {g.project.title}{" "}
                        <span className="font-normal text-muted-foreground">
                          · about {g.project.hours} h
                        </span>
                      </p>
                      <ol className="flex list-decimal flex-col gap-1 pl-5">
                        {g.project.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Say now
                    </p>
                    <p className="rounded-lg bg-muted/50 p-3 leading-relaxed">
                      {g.sayNow}
                    </p>
                    <Unverified numbers={g.unverified} />
                  </div>

                  {g.addOnceDone ? (
                    <div className="flex flex-col gap-1.5">
                      <p className="text-xs font-medium text-muted-foreground">
                        Add to your CV, only after you've done it
                      </p>
                      <div className="flex items-start justify-between gap-3 rounded-lg border border-dashed p-3">
                        <p className="leading-relaxed">{g.addOnceDone}</p>
                        <CopyButton text={g.addOnceDone} />
                      </div>
                    </div>
                  ) : null}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          <p className="text-xs text-muted-foreground">
            Plans use only your CV and the gaps found. Hours are estimates.{" "}
            {plan?.provider}/{plan?.modelId} ·{" "}
            {((plan?.ms ?? 0) / 1000).toFixed(1)}s
            {plan?.generatedAt
              ? ` · saved ${new Date(plan.generatedAt).toLocaleString("en-GB", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}`
              : ""}
          </p>
        </>
      ) : null}
    </div>
  );
}
