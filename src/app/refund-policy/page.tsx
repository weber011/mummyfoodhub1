"use client";

import Link from "next/link";
import { useSiteData } from "@/context/SiteContext";
import { DEFAULT_TERMS_CONTENT } from "@/lib/plans";

export default function RefundPolicy() {
  const { siteData } = useSiteData();
  const terms = { ...DEFAULT_TERMS_CONTENT, ...(siteData as any)?.termsContent };

  return (
    <div className="pt-32 pb-20 container mx-auto px-4 sm:px-6 lg:px-8 max-w-4xl min-h-screen">
      <h1 className="text-3xl md:text-5xl font-heading font-bold text-foreground mb-8">Cancellation &amp; Refund Policy</h1>
      <div className="bg-white p-6 rounded-2xl border border-border space-y-4 text-muted-foreground font-subheading text-base">
        {String(terms.refundAndCancellationTerms || "")
          .split("\n")
          .filter(Boolean)
          .map((line, i) => (
            <p key={i} className="leading-relaxed">{line}</p>
          ))}
        <Link href="/" className="text-primary font-bold hover:underline pt-4 inline-block">← Return to Home</Link>
      </div>
    </div>
  );
}
