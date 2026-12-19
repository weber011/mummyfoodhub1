"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, Loader2, Sparkles, Utensils, Send, ArrowLeft, CheckCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import toast from "react-hot-toast";

type MenuOption = {
  id: string;
  title: string;
  price: number;
  items: string[];
  sabjiOptions?: string[];
  extras?: Array<{ name: string; price: number }>;
  badge?: string;
  disabled?: boolean;
};

function SelectThaliInner() {
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const initialMeal = searchParams.get("meal") === "dinner" ? "dinner" : "lunch";
  const initialDate =
    searchParams.get("date") ||
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  const [mealType, setMealType] = useState<"lunch" | "dinner">(initialMeal);
  const [date, setDate] = useState(initialDate);
  const [todayMenu, setTodayMenu] = useState<MenuOption[]>([]);
  const [paneerInfo, setPaneerInfo] = useState({
    lunchAvailable: false,
    lunchName: "Paneer Special",
    dinnerAvailable: false,
    dinnerName: "Paneer Special",
  });
  const [loading, setLoading] = useState(true);

  const [customerName, setCustomerName] = useState(searchParams.get("name") || "");
  const [customerEmail, setCustomerEmail] = useState(searchParams.get("email") || "");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedSabjis, setSelectedSabjis] = useState<string[]>([]);
  const [breadOrRice, setBreadOrRice] = useState("4 Butter Roti + Dal + Salad");
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name || "");
      setCustomerEmail((prev) => prev || user.email || "");
      setCustomerPhone((prev) => prev || user.phone || "");
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/thali-selection?date=${encodeURIComponent(date)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.todayMenu)) setTodayMenu(data.todayMenu);
        if (data.paneer) setPaneerInfo(data.paneer);
      })
      .catch(() => toast.error("Failed to load today's menu"))
      .finally(() => setLoading(false));
  }, [date]);

  const activeMenuItem = useMemo(() => {
    const matched = todayMenu.filter((item) => {
      const text = `${item.id || ""} ${item.title || ""} ${item.badge || ""}`.toLowerCase();
      return text.includes(mealType) && !item.disabled;
    });
    return matched[0] || todayMenu.find((i) => !i.disabled) || todayMenu[0] || null;
  }, [todayMenu, mealType]);

  const sabjiOptions = useMemo(() => {
    const base = activeMenuItem?.sabjiOptions?.length
      ? [...activeMenuItem.sabjiOptions]
      : ["Aloo Gobi", "Dal Makhani", "Mix Veg", "Seasonal Sabji"];
    const pAvail = mealType === "lunch" ? paneerInfo.lunchAvailable : paneerInfo.dinnerAvailable;
    const pName = mealType === "lunch" ? paneerInfo.lunchName : paneerInfo.dinnerName;
    if (pAvail && pName && !base.includes(pName)) {
      base.push(pName);
    }
    return base;
  }, [activeMenuItem, mealType, paneerInfo]);

  const extraOptions = useMemo(() => {
    if (activeMenuItem?.extras?.length) {
      return activeMenuItem.extras.map((e) => `${e.name} (+₹${e.price})`);
    }
    return ["Butter Roti (+₹10)", "Ghee Roti (+₹15)", "100ml Raita (+₹10)", "1 Rasgulla (+₹10)"];
  }, [activeMenuItem]);

  useEffect(() => {
    setSelectedSabjis([]);
  }, [mealType]);

  const toggleSabji = (opt: string) => {
    setSelectedSabjis((prev) => {
      if (prev.includes(opt)) return prev.filter((s) => s !== opt);
      if (prev.length >= 2) {
        toast.error("You can choose up to 2 Sabjis for your Thali.");
        return prev;
      }
      return [...prev, opt];
    });
  };

  const toggleExtra = (opt: string) => {
    setSelectedExtras((prev) =>
      prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerEmail.trim()) {
      toast.error("Please enter your name and email.");
      return;
    }
    if (selectedSabjis.length === 0) {
      toast.error("Please select at least 1 Sabji for your thali.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/thali-selection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          mealType,
          customerName,
          customerEmail,
          customerPhone,
          thaliTitle: activeMenuItem?.title || `${mealType === "dinner" ? "Dinner" : "Lunch"} Thali`,
          selectedSabjis,
          breadOrRice,
          extras: selectedExtras,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not submit selection");
      setSubmitted(true);
      toast.success("Thali selection sent to kitchen & your email!");
    } catch (err: any) {
      toast.error(err.message || "Error submitting thali selection.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center py-32">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pt-24 pb-20 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Link
            href="/menu"
            className="w-10 h-10 bg-white rounded-full border border-border flex items-center justify-center hover:bg-gray-50 shadow-sm"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-heading font-black text-foreground">
              Customize Today&apos;s Thali
            </h1>
            <p className="text-xs text-muted-foreground font-subheading">
              Select what you want in your Thali — sent directly to our kitchen &amp; your email
            </p>
          </div>
        </div>

        {submitted ? (
          <div className="bg-white rounded-3xl p-8 border border-border shadow-xl text-center space-y-5">
            <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-9 h-9" />
            </div>
            <h2 className="text-2xl font-heading font-black text-foreground">
              Thali Selection Confirmed!
            </h2>
            <p className="text-sm text-muted-foreground font-subheading">
              We&apos;ve sent your <strong>{mealType === "dinner" ? "Dinner" : "Lunch"}</strong> thali choice to our kitchen and emailed a confirmation to <strong>{customerEmail}</strong>.
            </p>
            <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 text-left text-sm space-y-1">
              <p><strong>Date:</strong> {date}</p>
              <p><strong>Sabjis:</strong> {selectedSabjis.join(", ")}</p>
              <p><strong>Roti / Rice:</strong> {breadOrRice}</p>
              {selectedExtras.length > 0 && <p><strong>Extras:</strong> {selectedExtras.join(", ")}</p>}
              {notes && <p><strong>Notes:</strong> {notes}</p>}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                onClick={() => setSubmitted(false)}
                className="flex-1 py-3 border border-border rounded-xl font-bold text-sm hover:bg-gray-50"
              >
                Modify / Select Another
              </button>
              <Link
                href="/dashboard"
                className="flex-1 py-3 bg-primary text-white rounded-xl font-bold text-sm hover:bg-primary/90"
              >
                Go to Dashboard
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white rounded-3xl p-6 sm:p-8 border border-border shadow-sm space-y-6">
            {/* Meal Slot & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-foreground mb-2">Meal Slot</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-muted rounded-xl">
                  {(["lunch", "dinner"] as const).map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setMealType(slot)}
                      className={`py-2.5 rounded-lg text-xs font-bold capitalize transition-all ${
                        mealType === slot
                          ? "bg-primary text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {slot === "lunch" ? "☀️ Lunch" : "🌙 Dinner"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-foreground mb-2">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full border border-border rounded-xl px-3 py-2.5 text-sm font-subheading focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            {/* Today's Base Menu Highlight */}
            {activeMenuItem && (
              <div className="bg-[#FAF7F2] border border-[#EDE5DA] rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> {activeMenuItem.title}
                  </span>
                  <span className="text-sm font-black text-primary">₹{activeMenuItem.price}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(activeMenuItem.items || []).map((it, idx) => (
                    <span key={idx} className="text-[11px] bg-white border border-border px-2.5 py-1 rounded-full text-foreground/80">
                      {it}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Choose Sabjis */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase text-foreground flex items-center gap-1.5">
                  <Utensils className="w-3.5 h-3.5 text-primary" /> Choose What Sabjis You Want (Pick up to 2) *
                </label>
                <span className="text-xs font-bold text-primary">{selectedSabjis.length}/2 Selected</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sabjiOptions.map((opt) => {
                  const selected = selectedSabjis.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleSabji(opt)}
                      className={`p-3 rounded-xl border-2 text-left text-sm font-semibold flex items-center justify-between transition-all ${
                        selected
                          ? "border-primary bg-primary/5 text-primary"
                          : "border-border hover:border-primary/40 bg-white text-foreground"
                      }`}
                    >
                      <span>{opt}</span>
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          selected ? "bg-primary border-primary text-white" : "border-gray-300"
                        }`}
                      >
                        {selected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Roti / Rice Preference */}
            <div>
              <label className="block text-xs font-bold uppercase text-foreground mb-2">
                Roti / Rice Preference in Thali
              </label>
              <select
                value={breadOrRice}
                onChange={(e) => setBreadOrRice(e.target.value)}
                className="w-full border border-border rounded-xl px-3 py-2.5 text-sm font-subheading bg-white focus:outline-none focus:border-primary"
              >
                <option value="4 Butter Roti + Dal + Salad">4 Butter Roti + Dal + Salad</option>
                <option value="2 Butter Roti + Steamed Rice + Dal + Salad">2 Butter Roti + Steamed Rice + Dal + Salad</option>
                <option value="Steamed Rice + Dal + Salad (No Roti)">Steamed Rice + Dal + Salad (No Roti)</option>
                <option value="4 Plain Roti + Dal + Salad">4 Plain Roti + Dal + Salad</option>
              </select>
            </div>

            {/* Optional Extras */}
            <div>
              <label className="block text-xs font-bold uppercase text-foreground mb-2">
                Optional Extras / Add-ons
              </label>
              <div className="flex flex-wrap gap-2">
                {extraOptions.map((ext) => {
                  const active = selectedExtras.includes(ext);
                  return (
                    <button
                      key={ext}
                      type="button"
                      onClick={() => toggleExtra(ext)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                        active
                          ? "bg-primary text-white border-primary"
                          : "bg-gray-50 text-foreground border-border hover:border-primary/40"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {ext}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Your Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Phone</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-foreground mb-1">Special Cooking Instructions</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Less oil, less spicy, no onion/garlic..."
                className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-primary hover:bg-primary/90 text-white font-bold py-4 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              <span>{submitting ? "Sending Selection..." : "Send Thali Choice to Kitchen & Email"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function SelectThaliPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center py-32">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <SelectThaliInner />
    </Suspense>
  );
}
