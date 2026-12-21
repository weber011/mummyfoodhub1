"use client";

import Link from "next/link";
import { useSiteData } from "@/context/SiteContext";
import { DEFAULT_TERMS_CONTENT } from "@/lib/plans";

export default function Terms() {
  const { siteData } = useSiteData();
  const terms = { ...DEFAULT_TERMS_CONTENT, ...(siteData as any)?.termsContent };

  const renderLines = (text: string) =>
    String(text || "")
      .split("\n")
      .filter(Boolean)
      .map((line, i) => (
        <p key={i} className="mb-2 leading-relaxed">
          {line}
        </p>
      ));

  return (
    <div className="pt-32 pb-20 container mx-auto px-4 sm:px-6 lg:px-8 max-w-4xl min-h-screen">
      <h1 className="text-3xl md:text-5xl font-heading font-bold text-foreground mb-8">Terms &amp; Conditions</h1>
      <div className="space-y-8 text-muted-foreground font-subheading text-base">
        <div className="bg-white p-6 rounded-2xl border border-border">
          <h2 className="text-xl font-heading font-bold text-foreground mb-3">General Terms</h2>
          {renderLines(terms.generalTerms)}
        </div>
        <div className="bg-white p-6 rounded-2xl border border-border">
          <h2 className="text-xl font-heading font-bold text-foreground mb-3">Orders, Advance Booking &amp; Delivery</h2>
          {renderLines(terms.ordersDeliveryTerms)}
        </div>
        <div className="bg-white p-6 rounded-2xl border border-border">
          <h2 className="text-xl font-heading font-bold text-foreground mb-3">Subscriptions &amp; Validity Policy</h2>
          {renderLines(terms.subscriptionsTerms)}
        </div>
        <div className="bg-white p-6 rounded-2xl border border-border">
          <h2 className="text-xl font-heading font-bold text-foreground mb-3">Meal Skipping &amp; Shifting Policy</h2>
          {renderLines(terms.skipAndShiftTerms)}
        </div>
        <Link href="/" className="text-primary font-bold hover:underline inline-block">← Return to Home</Link>
      </div>
    </div>
  );
}
