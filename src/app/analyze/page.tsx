import type { Metadata } from "next";
import { Suspense } from "react";
import { AnalyzerWorkbench } from "@/components/analyzer-workbench";

export const metadata: Metadata = {
  title: "Analyze"
};

export default function AnalyzePage() {
  return (
    <Suspense fallback={<div className="skeleton" aria-label="Loading analyzer" />}>
      <AnalyzerWorkbench />
    </Suspense>
  );
}
