"use client";

import { useState } from "react";
import { Mail, FileText, Send, RotateCcw, Loader2, CheckCircle } from "lucide-react";
import { DEFAULT_EMAIL_TEMPLATES, DEFAULT_TERMS_CONTENT } from "@/lib/plans";
import type { EmailTemplateKey } from "@/lib/types";
import toast from "react-hot-toast";

const TEMPLATE_META: Array<{ key: EmailTemplateKey; label: string; vars: string }> = [
  {
    key: "order_confirmed",
    label: "Order Confirmed Email",
    vars: "{{customerName}}, {{orderNumber}}, {{totalAmount}}, {{deliveryCharge}}, {{deliveryTime}}, {{paymentMethod}}",
  },
  {
    key: "order_delivered",
    label: "Order Delivered Email",
    vars: "{{customerName}}, {{orderNumber}}, {{totalAmount}}, {{deliveryCharge}}, {{paymentMethod}}",
  },
  {
    key: "subscription_activated",
    label: "Subscription Activated Email",
    vars: "{{customerName}}, {{planName}}, {{planPrice}}, {{totalMeals}}, {{validityDays}}, {{startDate}}, {{endDate}}",
  },
  {
    key: "daily_menu_broadcast",
    label: "Daily Menu Email",
    vars: "{{customerName}}, {{mealLabel}}, {{date}}",
  },
  {
    key: "custom_notice",
    label: "Custom / Pricing Notice Preset",
    vars: "{{customerName}}",
  },
];

export function EmailAndTermsTab({
  data,
  setData,
  creds,
  users,
  subs,
}: {
  data: any;
  setData: (fn: (prev: any) => any) => void;
  creds: { u: string; p: string };
  users: any[];
  subs: any[];
}) {
  const [selectedTpl, setSelectedTpl] = useState<EmailTemplateKey>("subscription_activated");

  // Quick Send Custom / Pricing Email state
  const [sendTarget, setSendTarget] = useState<"custom" | "subscribers" | "all">("custom");
  const [customRecipient, setCustomRecipient] = useState("");
  const [sendSubject, setSendSubject] = useState(
    data.emailTemplates?.custom_notice?.subject || DEFAULT_EMAIL_TEMPLATES.custom_notice.subject
  );
  const [sendHeading, setSendHeading] = useState(
    data.emailTemplates?.custom_notice?.heading || DEFAULT_EMAIL_TEMPLATES.custom_notice.heading
  );
  const [sendBody, setSendBody] = useState(
    data.emailTemplates?.custom_notice?.intro || DEFAULT_EMAIL_TEMPLATES.custom_notice.intro
  );
  const [sendPricing, setSendPricing] = useState(
    data.emailTemplates?.custom_notice?.pricingNote || DEFAULT_EMAIL_TEMPLATES.custom_notice.pricingNote || ""
  );
  const [sendingEmail, setSendingEmail] = useState(false);

  const templates = { ...DEFAULT_EMAIL_TEMPLATES, ...(data.emailTemplates || {}) };
  const currentTpl = templates[selectedTpl] || DEFAULT_EMAIL_TEMPLATES[selectedTpl];
  const terms = { ...DEFAULT_TERMS_CONTENT, ...(data.termsContent || {}) };

  const updateTemplateField = (field: string, value: string) => {
    setData((d: any) => ({
      ...d,
      emailTemplates: {
        ...DEFAULT_EMAIL_TEMPLATES,
        ...(d.emailTemplates || {}),
        [selectedTpl]: {
          ...(d.emailTemplates?.[selectedTpl] || DEFAULT_EMAIL_TEMPLATES[selectedTpl]),
          [field]: value,
        },
      },
    }));
  };

  const resetTemplate = () => {
    setData((d: any) => ({
      ...d,
      emailTemplates: {
        ...DEFAULT_EMAIL_TEMPLATES,
        ...(d.emailTemplates || {}),
        [selectedTpl]: { ...DEFAULT_EMAIL_TEMPLATES[selectedTpl] },
      },
    }));
    toast.success("Template reset to default (click Save Changes above to persist).");
  };

  const updateTermsField = (field: keyof typeof DEFAULT_TERMS_CONTENT, value: string) => {
    setData((d: any) => ({
      ...d,
      termsContent: {
        ...DEFAULT_TERMS_CONTENT,
        ...(d.termsContent || {}),
        [field]: value,
        updatedAt: new Date().toISOString(),
      },
    }));
  };

  const handleSendCustomEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    let recipients: string[] = [];
    if (sendTarget === "custom") {
      recipients = customRecipient
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes("@"));
    } else if (sendTarget === "subscribers") {
      recipients = Array.from(
        new Set(
          subs
            .filter((s) => s.status === "active" && s.customerEmail)
            .map((s) => String(s.customerEmail).trim().toLowerCase())
        )
      );
    } else {
      recipients = Array.from(
        new Set(users.filter((u) => u.email).map((u) => String(u.email).trim().toLowerCase()))
      );
    }

    if (recipients.length === 0) {
      toast.error("No valid recipient email addresses found.");
      return;
    }

    setSendingEmail(true);
    try {
      const auth = "Basic " + Buffer.from(`${creds.u}:${creds.p}`).toString("base64");
      const res = await fetch("/api/admin/send-custom-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: auth },
        body: JSON.stringify({
          recipients,
          subject: sendSubject,
          heading: sendHeading,
          bodyText: sendBody,
          pricingNote: sendPricing,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send");
      toast.success(json.message || "Email sent!");
    } catch (err: any) {
      toast.error(err.message || "Failed to send email");
    } finally {
      setSendingEmail(false);
    }
  };

  const selectedMeta = TEMPLATE_META.find((t) => t.key === selectedTpl)!;

  return (
    <div className="space-y-8">
      {/* ── 1. EDIT AUTOMATED EMAIL FORMATS & PRICING ── */}
      <div className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
              <Mail className="w-5 h-5 text-primary" /> Customize Email Formats &amp; Pricing Notes
            </h2>
            <p className="text-xs text-muted-foreground font-subheading mt-0.5">
              Edit automated email wording, subjects, and pricing notes (remember to click <strong>Save Changes</strong> in the top bar).
            </p>
          </div>
          <button
            type="button"
            onClick={resetTemplate}
            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border border-border hover:bg-gray-100 self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Selected Template
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {TEMPLATE_META.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSelectedTpl(t.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                selectedTpl === t.key
                  ? "bg-primary text-white border-primary"
                  : "bg-gray-50 text-foreground border-border hover:bg-gray-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-[11px] text-blue-900">
          <strong>Available Dynamic Variables:</strong> <span className="font-mono">{selectedMeta.vars}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Email Subject</label>
            <input
              type="text"
              value={currentTpl.subject || ""}
              onChange={(e) => updateTemplateField("subject", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Heading Inside Email</label>
            <input
              type="text"
              value={currentTpl.heading || ""}
              onChange={(e) => updateTemplateField("heading", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-foreground mb-1">Main Message / Format</label>
            <textarea
              rows={3}
              value={currentTpl.intro || ""}
              onChange={(e) => updateTemplateField("intro", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Pricing / Amount Note</label>
            <input
              type="text"
              value={currentTpl.pricingNote || ""}
              onChange={(e) => updateTemplateField("pricingNote", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Footer Note</label>
            <input
              type="text"
              value={currentTpl.footerNote || ""}
              onChange={(e) => updateTemplateField("footerNote", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
        </div>
      </div>

      {/* ── 2. SEND CUSTOM / UPDATED PRICING EMAIL DIRECTLY ── */}
      <div className="bg-white rounded-2xl border border-primary/20 p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-lg font-heading font-bold text-foreground flex items-center gap-2">
            <Send className="w-5 h-5 text-primary" /> Send Custom / Pricing Email Now
          </h3>
          <p className="text-xs text-muted-foreground font-subheading">
            Send a slightly different pricing quote, plan offer, or custom update directly to any customer or subscriber group.
          </p>
        </div>

        <form onSubmit={handleSendCustomEmail} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-foreground mb-1">Recipients</label>
              <select
                value={sendTarget}
                onChange={(e) => setSendTarget(e.target.value as any)}
                className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-gray-50"
              >
                <option value="custom">Specific Email Address(es)</option>
                <option value="subscribers">All Active Subscribers ({subs.filter(s => s.status === 'active' && s.customerEmail).length})</option>
                <option value="all">All Registered Customers ({users.filter(u => u.email).length})</option>
              </select>
            </div>
            {sendTarget === "custom" && (
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Customer Email(s) (comma-separated)</label>
                <input
                  type="text"
                  required
                  placeholder="customer@gmail.com, second@gmail.com"
                  value={customRecipient}
                  onChange={(e) => setCustomRecipient(e.target.value)}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-foreground mb-1">Subject *</label>
              <input
                type="text"
                required
                value={sendSubject}
                onChange={(e) => setSendSubject(e.target.value)}
                className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground mb-1">Heading *</label>
              <input
                type="text"
                required
                value={sendHeading}
                onChange={(e) => setSendHeading(e.target.value)}
                className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Message Body *</label>
            <textarea
              rows={4}
              required
              value={sendBody}
              onChange={(e) => setSendBody(e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Highlighted Pricing Box (optional)</label>
            <input
              type="text"
              value={sendPricing}
              onChange={(e) => setSendPricing(e.target.value)}
              placeholder="e.g. Special Offer: 12 Meals Basic Plan @ ₹1,080 (20 Days Validity)"
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={sendingEmail}
            className="px-5 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
          >
            {sendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sendingEmail ? "Sending..." : "Send Email Now"}
          </button>
        </form>
      </div>

      {/* ── 3. EDIT ALL WEBSITE TERMS & CONDITIONS (T&C) ── */}
      <div className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" /> Terms &amp; Conditions Editor (All Pages)
            </h2>
            <p className="text-xs text-muted-foreground font-subheading mt-0.5">
              Changes here update <code className="bg-gray-100 px-1 rounded">/subscription</code>, <code className="bg-gray-100 px-1 rounded">/terms</code>, and <code className="bg-gray-100 px-1 rounded">/refund-policy</code> immediately after clicking Save Changes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setData((d: any) => ({ ...d, termsContent: { ...DEFAULT_TERMS_CONTENT } }));
              toast.success("All T&C reset to defaults (click Save Changes to persist).");
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border border-border hover:bg-gray-100 self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset All T&amp;C
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Subscriptions Policy &amp; T&amp;C (shown on /subscription &amp; /terms)</label>
            <textarea
              rows={5}
              value={terms.subscriptionsTerms || ""}
              onChange={(e) => updateTermsField("subscriptionsTerms", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-subheading"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Orders, GPS &amp; Delivery T&amp;C (shown on /terms)</label>
            <textarea
              rows={4}
              value={terms.ordersDeliveryTerms || ""}
              onChange={(e) => updateTermsField("ordersDeliveryTerms", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-subheading"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Meal Skipping, Shifting &amp; 2-Hour Lock Policy</label>
            <textarea
              rows={3}
              value={terms.skipAndShiftTerms || ""}
              onChange={(e) => updateTermsField("skipAndShiftTerms", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-subheading"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">Cancellation &amp; Refund Policy (shown on /refund-policy)</label>
            <textarea
              rows={3}
              value={terms.refundAndCancellationTerms || ""}
              onChange={(e) => updateTermsField("refundAndCancellationTerms", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-subheading"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1">General Website T&amp;C</label>
            <textarea
              rows={3}
              value={terms.generalTerms || ""}
              onChange={(e) => updateTermsField("generalTerms", e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-subheading"
            />
          </div>
        </div>
        <p className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
          <CheckCircle className="w-3.5 h-3.5" /> Remember to click &ldquo;Save Changes&rdquo; at the top right to save templates &amp; T&amp;C live.
        </p>
      </div>
    </div>
  );
}
