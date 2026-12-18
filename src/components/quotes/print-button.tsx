"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ label = "Print / Save as PDF" }: { label?: string }) {
  return (
    <Button type="button" variant="accent" onClick={() => window.print()}>
      <Printer /> {label}
    </Button>
  );
}
