"use client";

import { HorizontalBarChart, type BarDatum } from "@/components/charts/bar-chart-card";

const STATUS_COLORS: Record<string, string> = {
  "Not called": "#94a3b8",
  "No answer": "#d97706",
  Interested: "#dc2626",
  "Management call": "#0284c7",
  "Quote requested": "#0369a1",
  "Quote sent": "#0d9488",
  "Follow-up": "#0f2744",
  Won: "#15803d",
  Lost: "#64748b",
  "Do not contact": "#64748b",
  "Invalid number": "#64748b",
};

export function PipelineChart({ data }: { data: BarDatum[] }) {
  return <HorizontalBarChart data={data} label="Leads by call status" colors={STATUS_COLORS} />;
}

export function StateChart({ data }: { data: BarDatum[] }) {
  return <HorizontalBarChart data={data} label="Leads by state" color="#0d9488" />;
}
