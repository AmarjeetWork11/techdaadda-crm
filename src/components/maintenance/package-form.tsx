"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveMaintenancePackageAction } from "@/app/actions/opportunities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function PackageForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [monthly, setMonthly] = useState("");
  const [hours, setHours] = useState("");
  const [extra, setExtra] = useState("999");
  const [scope, setScope] = useState("");

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await saveMaintenancePackageAction({
            name,
            monthly_amount_inr: Number(monthly),
            included_hours: Number(hours),
            extra_hour_inr: Number(extra),
            service_scope: scope,
          });
          if (!res.ok) toast.error(res.error);
          else {
            toast.success("Package saved");
            setName("");
            setMonthly("");
            setHours("");
            setScope("");
            router.refresh();
          }
        });
      }}
    >
      <div>
        <Label>Package name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div>
        <Label>Monthly amount INR</Label>
        <Input value={monthly} onChange={(e) => setMonthly(e.target.value)} required />
      </div>
      <div>
        <Label>Included hours</Label>
        <Input value={hours} onChange={(e) => setHours(e.target.value)} required />
      </div>
      <div>
        <Label>Additional hour INR</Label>
        <Input value={extra} onChange={(e) => setExtra(e.target.value)} required />
      </div>
      <div className="sm:col-span-2">
        <Label>Agreed service scope</Label>
        <Textarea rows={2} value={scope} onChange={(e) => setScope(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending}>
        Save custom package
      </Button>
    </form>
  );
}
