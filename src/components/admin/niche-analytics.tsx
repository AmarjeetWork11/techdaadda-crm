import Link from "next/link";
import { BookOpen, Lightbulb, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { NicheAnalytics } from "@/lib/leads/queries";
import { formatINR } from "@/lib/utils/currency";

const PITCH_TIPS: Array<{ niche: string; tip: string }> = [
  {
    niche: "Restaurant / Café",
    tip: "Lead with online orders + Google Maps visibility. Offer a simple menu site + WhatsApp enquiry in 7–10 days.",
  },
  {
    niche: "Gym / Salon",
    tip: "Pitch booking + before/after gallery. Emphasize local SEO so nearby searches find them first.",
  },
  {
    niche: "Coaching / Education",
    tip: "Focus on course pages, fee enquiry form, and parent trust (testimonials). Fast brochure site first, app later.",
  },
  {
    niche: "Clinic / Healthcare",
    tip: "Appointment CTA + doctor profiles. Stress mobile speed and clear phone/WhatsApp for walk-ins.",
  },
  {
    niche: "Retail / Local shop",
    tip: "Catalog + location + offers. Suggest starting price for a 5–8 page site, upsell catalog later.",
  },
];

export function NicheAnalyticsPanel({ data }: { data: NicheAnalytics }) {
  const pitchPct =
    data.totals.active > 0 ? Math.round((data.totals.with_pitch / data.totals.active) * 100) : 0;
  const scriptPct =
    data.totals.active > 0 ? Math.round((data.totals.with_script / data.totals.active) * 100) : 0;
  const weakNiches = data.niches
    .filter((n) => n.total >= 3 && n.with_pitch / n.total < 0.4)
    .slice(0, 6);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Active leads"
          value={data.totals.active}
          hint="Non-archived, not in trash"
        />
        <Metric
          label="Pitch coverage"
          value={`${pitchPct}%`}
          hint={`${data.totals.with_pitch} with suggested pitch · ${data.totals.missing_pitch} missing`}
        />
        <Metric
          label="Script coverage"
          value={`${scriptPct}%`}
          hint={`${data.totals.with_script} with calling script · ${data.totals.missing_script} missing`}
        />
        <Metric
          label="Uncategorized"
          value={data.totals.missing_category}
          hint="Add a niche/category so filters and coaching work"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="size-5 text-accent-strong" />
            Niche breakdown
          </CardTitle>
          <CardDescription>
            Category = niche. Use this to coach Diwakar on where to focus calls and which pitches to fill in.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          {data.niches.length === 0 ? (
            <p className="px-6 pb-4 text-sm text-muted-foreground">No active leads yet.</p>
          ) : (
            <>
              <ul className="divide-y divide-border md:hidden">
                {data.niches.slice(0, 20).map((n) => (
                  <li key={n.niche} className="space-y-2 px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/leads?category=${encodeURIComponent(n.niche === "(Uncategorized)" ? "" : n.niche)}`}
                        className="font-semibold text-navy-900 hover:underline"
                      >
                        {n.niche}
                      </Link>
                      <Badge variant="navy">{n.total}</Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      Interested {n.interested} · Won {n.won} · Lost {n.lost} · Untouched {n.untouched}
                    </p>
                    <p className="text-xs text-slate-600">
                      Pitch {n.with_pitch}/{n.total} · Script {n.with_script}/{n.total}
                      {n.avg_price != null ? ` · Avg ${formatINR(n.avg_price)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Niche</TableHead>
                      <TableHead className="text-right">Leads</TableHead>
                      <TableHead className="text-right">Interested</TableHead>
                      <TableHead className="text-right">Won</TableHead>
                      <TableHead className="text-right">Lost</TableHead>
                      <TableHead className="text-right">Untouched</TableHead>
                      <TableHead className="text-right">Pitch</TableHead>
                      <TableHead className="text-right">Script</TableHead>
                      <TableHead className="text-right">Avg price</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.niches.slice(0, 40).map((n) => (
                      <TableRow key={n.niche}>
                        <TableCell className="font-semibold">
                          <Link
                            href={
                              n.niche === "(Uncategorized)"
                                ? "/leads"
                                : `/leads?category=${encodeURIComponent(n.niche)}`
                            }
                            className="text-navy-900 hover:text-accent-strong hover:underline"
                          >
                            {n.niche}
                          </Link>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{n.total}</TableCell>
                        <TableCell className="text-right tabular-nums">{n.interested}</TableCell>
                        <TableCell className="text-right tabular-nums text-green-700">{n.won}</TableCell>
                        <TableCell className="text-right tabular-nums">{n.lost}</TableCell>
                        <TableCell className="text-right tabular-nums">{n.untouched}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {n.with_pitch}/{n.total}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {n.with_script}/{n.total}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {n.avg_price == null ? "—" : formatINR(n.avg_price)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lightbulb className="size-4 text-accent-strong" />
              Guidance gaps
            </CardTitle>
            <CardDescription>Niches with enough volume but weak pitch coverage — fill these first.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {weakNiches.length === 0 ? (
              <p className="text-sm text-muted-foreground">Pitch coverage looks healthy across larger niches.</p>
            ) : (
              weakNiches.map((n) => (
                <div
                  key={n.niche}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                >
                  <span className="font-medium text-navy-900">{n.niche}</span>
                  <span className="text-xs text-muted-foreground">
                    Pitch on {n.with_pitch}/{n.total} ·{" "}
                    <Link
                      href={`/leads?category=${encodeURIComponent(n.niche)}`}
                      className="font-semibold text-accent-strong hover:underline"
                    >
                      Open leads
                    </Link>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="size-4 text-accent-strong" />
              How to pitch (quick playbook)
            </CardTitle>
            <CardDescription>
              Use these on Log call + Suggested pitch fields so sales has a consistent opener.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {PITCH_TIPS.map((t) => (
              <div key={t.niche} className="rounded-md border border-border bg-surface/60 px-3 py-2">
                <p className="text-sm font-semibold text-navy-900">{t.niche}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{t.tip}</p>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Tip: open a lead → Details → fill <strong>Suggested pitch</strong> and <strong>Calling script</strong>. Diwakar
              sees them when logging calls.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <Card className="p-4">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums text-navy-900">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </Card>
  );
}
