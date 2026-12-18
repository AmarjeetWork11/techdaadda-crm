export interface NichePlaybook {
  id: string;
  label: string;
  match: RegExp;
  pitch: string;
  objections: string[];
  sampleSites: string[];
  typicalPriceHint: string;
}

/** Category → sales playbook for the call card. */
export const NICHE_PLAYBOOKS: NichePlaybook[] = [
  {
    id: "hotel",
    label: "Hotel / Homestay",
    match: /hotel|homestay|resort|pg|hostel|bnb|lodge/i,
    pitch:
      "Show how a booking-ready website + WhatsApp enquiry form cuts OTA commission and fills empty rooms from direct traffic.",
    objections: [
      "We already use Booking.com — explain direct booking savings.",
      "No time to manage site — offer maintenance plan.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹25k–₹60k site + monthly maintenance",
  },
  {
    id: "clinic",
    label: "Clinic / Hospital",
    match: /clinic|hospital|dental|doctor|physio|ayurved|patholog/i,
    pitch:
      "Patient trust page + appointment WhatsApp CTA. Rank locally for treatments; reduce no-shows with reminders.",
    objections: [
      "Privacy concerns — keep patient data off the public site.",
      "Already on Practo — position as owned brand presence.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹20k–₹45k + optional booking form",
  },
  {
    id: "school",
    label: "School / Coaching",
    match: /school|coaching|tuition|academy|institute|college|edu/i,
    pitch:
      "Admissions landing page, fee enquiry form, and batch highlights parents can share on WhatsApp.",
    objections: [
      "Parents find us on Google Maps — add Maps + website combo.",
      "Budget tight — start with a single landing page.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹15k–₹40k admissions site",
  },
  {
    id: "gym",
    label: "Gym / Salon",
    match: /gym|salon|spa|fitness|yoga|beauty|parlour|parlor/i,
    pitch:
      "Membership offers, before/after gallery, and one-tap WhatsApp trial booking to fill off-peak slots.",
    objections: [
      "Instagram is enough — website converts walk-ins who search Google.",
      "Staff will not update — we maintain monthly.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹18k–₹35k + offer banners",
  },
  {
    id: "restaurant",
    label: "Restaurant / Cafe",
    match: /restaurant|cafe|café|dhaba|cloud kitchen|bakery|food/i,
    pitch:
      "Menu + Google-ready page, table / catering enquiry, and festival offer landing without aggregator fees.",
    objections: [
      "Zomato covers us — pitch owned brand + catering leads.",
      "Menu changes often — easy CMS / WhatsApp update.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹15k–₹40k menu site",
  },
  {
    id: "construction",
    label: "Construction / Banquet",
    match: /construction|builder|banquet|contractor|interior|architect/i,
    pitch:
      "Project portfolio + enquiry form for high-ticket leads who will not trust only Instagram DMs.",
    objections: [
      "Leads come from referrals — website legitimizes quotes.",
      "Long sales cycle — nurture with case studies.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹30k–₹80k portfolio site",
  },
  {
    id: "movers",
    label: "Movers / Logistics",
    match: /mover|packers|transport|logistics|courier|shifting/i,
    pitch:
      "City-wise service pages + instant quote WhatsApp so search traffic converts same day.",
    objections: [
      "Seasonal business — keep a lean always-on page.",
      "Price wars — differentiate with insurance / tracking story.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹12k–₹30k lead-gen site",
  },
  {
    id: "b2b",
    label: "B2B / Manufacturing",
    match: /manufactur|factory|wholesale|b2b|trading|export|industrial/i,
    pitch:
      "Catalogue + RFQ form so distributors and buyers find you beyond IndiaMART listings.",
    objections: [
      "IndiaMART is enough — owned site ranks for brand + niche keywords.",
      "Complex catalogue — phased PDF / category rollout.",
    ],
    sampleSites: ["https://techdaadda.netlify.app"],
    typicalPriceHint: "₹40k–₹1.2L B2B site",
  },
];

export function playbookForCategory(category: string | null | undefined): NichePlaybook | null {
  if (!category?.trim()) return null;
  return NICHE_PLAYBOOKS.find((p) => p.match.test(category)) ?? null;
}
