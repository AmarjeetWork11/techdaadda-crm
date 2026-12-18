/** Shared WhatsApp message builder (template placeholders). */
export function buildWhatsAppMessage(
  template: string,
  businessName: string,
  callerName: string,
  extras?: { pitch?: string | null; followupNote?: string | null },
): string {
  let text = template
    .replaceAll("{{business_name}}", businessName || "there")
    .replaceAll("{{caller_name}}", callerName || "TechDaAdda");

  const pitch = extras?.pitch?.trim();
  const followup = extras?.followupNote?.trim();
  if (pitch && !text.includes(pitch)) {
    text = `${text}\n\n${pitch}`;
  } else if (followup && !text.includes(followup)) {
    text = `${text}\n\n${followup}`;
  }
  return text.trim();
}

export const DEFAULT_WA_TEMPLATE =
  "Hello {{business_name}}, this is {{caller_name}} from TechDaAdda. Following up on our discussion about your website/app needs. When would be a good time to connect?";
