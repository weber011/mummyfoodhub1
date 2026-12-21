"use client";

import { useState, useEffect, useCallback } from "react";
import { AlertCircle, RefreshCw, CalendarPlus, Loader2 } from "lucide-react";
import toast from "react-hot-toast";

type SkippedMealItem = {
  id: string;
  customerName: string;
  customerPhone?: string;
  mealType: "lunch" | "dinner";
  scheduledDate: string;
  skipRequestedAt?: string;
  subscriptionId: string;
  planName: string;
  skipReason?: string;
  deliveryPreference?: string;
};

export function SkippedMealsTab({ creds }: { creds: { u: string; p: string } }) {
  const todayIst = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const [selectedDate, setSelectedDate] = useState(todayIst);
  const [rangeFilter, setRangeFilter] = useState<"daily" | "weekly" | "monthly">("daily");
  const [skippedMeals, setSkippedMeals] = useState<SkippedMealItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Admin Multi-Day Customer Leave Form
  const [subs, setSubs] = useState<any[]>([]);
  const [leaveSubId, setLeaveSubId] = useState("");
  const [leaveStartDate, setLeaveStartDate] = useState(todayIst);
  const [leaveDays, setLeaveDays] = useState(5);
  const [leaveMealType, setLeaveMealType] = useState<"all" | "lunch" | "dinner">("all");
  const [leaveReason, setLeaveReason] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const authHeader = "Basic " + Buffer.from(`${creds.u}:${creds.p}`).toString("base64");

  const fetchSkips = useCallback(async () => {
    setLoading(true);
    try {
      if (rangeFilter === "daily") {
        const res = await fetch(`/api/admin/meals?date=${selectedDate}&status=skipped`, {
          headers: { Authorization: authHeader },
        });
        const json = await res.json();
        setSkippedMeals(json.meals || []);
      } else {
        const daysToFetch = rangeFilter === "weekly" ? 7 : 30;
        const base = new Date(`${selectedDate}T12:00:00+05:30`);
        const dates: string[] = [];
        for (let i = 0; i < daysToFetch; i++) {
          const d = new Date(base.getTime() + i * 86400000);
          dates.push(d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
        }
        const results = await Promise.all(
          dates.map(d =>
            fetch(`/api/admin/meals?date=${d}&status=skipped`, { headers: { Authorization: authHeader } })
              .then(r => r.json())
              .then(j => j.meals || [])
              .catch(() => [])
          )
        );
        const flat = results.flat().sort((a: any, b: any) => a.scheduledDate.localeCompare(b.scheduledDate));
        setSkippedMeals(flat);
      }
    } catch {
      toast.error("Failed to load skipped meals.");
    } finally {
      setLoading(false);
    }
  }, [authHeader, selectedDate, rangeFilter]);

  useEffect(() => {
    fetchSkips();
  }, [fetchSkips]);

  useEffect(() => {
    fetch("/api/admin/subscriptions", { headers: { Authorization: authHeader } })
      .then(r => r.json())
      .then(j => {
        const active = (j.subscriptions || []).filter((s: any) => s.status === "active");
        setSubs(active);
        if (active.length > 0 && !leaveSubId) setLeaveSubId(active[0].id);
      })
      .catch(() => {});
  }, [authHeader]);

  const handleLogMultiDayLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveSubId) { toast.error("Please select a subscriber."); return; }
    setSubmittingLeave(true);
    try {
      const res = await fetch("/api/admin/subscriptions/skip", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({
          subscriptionId: leaveSubId,
          startDate: leaveStartDate,
          days: leaveDays,
          mealType: leaveMealType,
          reason: leaveReason || `${leaveDays}-day leave`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to log leave");
      toast.success(json.message || "Multi-day leave recorded!");
      setLeaveReason("");
      fetchSkips();
    } catch (err: any) {
      toast.error(err.message || "Error recording leave");
    } finally {
      setSubmittingLeave(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ADMIN MULTI-DAY LEAVE LOGGER */}
      <div className="bg-white rounded-2xl border border-primary/20 p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-lg font-heading font-bold text-foreground flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-primary" /> Record Multi-Day Customer Leave (e.g., Next 5 Days)
          </h3>
          <p className="text-xs text-muted-foreground font-subheading">
            Directly mark leave for multiple consecutive days in one click — skipped meals stay safely in customer balance.
          </p>
        </div>

        <form onSubmit={handleLogMultiDayLeave} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-foreground mb-1">Active Subscriber *</label>
            <select
              value={leaveSubId}
              onChange={(e) => setLeaveSubId(e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-bold"
            >
              {subs.length === 0 && <option value="">No active subscribers</option>}
              {subs.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.customerName || "Customer"} — {s.planName} ({Math.max(0, (s.totalMeals || 0) - (s.usedMeals || 0))} left)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-foreground mb-1">From Date *</label>
            <input
              type="date"
              value={leaveStartDate}
              onChange={(e) => setLeaveStartDate(e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-foreground mb-1">No. of Days (1–30) *</label>
            <input
              type="number"
              min={1}
              max={30}
              value={leaveDays}
              onChange={(e) => setLeaveDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-bold"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-foreground mb-1">Meal Slot</label>
            <select
              value={leaveMealType}
              onChange={(e) => setLeaveMealType(e.target.value as any)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white font-bold"
            >
              <option value="all">All Plan Meals</option>
              <option value="lunch">Lunch Only</option>
              <option value="dinner">Dinner Only</option>
            </select>
          </div>
          <div>
            <button
              type="submit"
              disabled={submittingLeave || subs.length === 0}
              className="w-full bg-primary hover:bg-primary/90 text-white font-bold py-2 px-4 rounded-xl text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {submittingLeave ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarPlus className="w-3.5 h-3.5" />}
              Apply Leave
            </button>
          </div>
          <div className="sm:col-span-2 lg:col-span-6">
            <input
              type="text"
              placeholder="Optional leave note (e.g. Travelling out of station for 5 days)"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-gray-50"
            />
          </div>
        </form>
      </div>

      {/* SKIPPED MEALS LOG */}
      <div className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-border">
          <div>
            <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-amber-600" /> Skipped Meals ({skippedMeals.length})
            </h2>
            <p className="text-xs text-muted-foreground font-subheading">
              Filter customer leaves &amp; skips Daily, Weekly, or Monthly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["daily", "weekly", "monthly"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setRangeFilter(mode)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize border transition-colors ${
                  rangeFilter === mode
                    ? "bg-primary text-white border-primary"
                    : "bg-gray-50 text-foreground border-border hover:bg-gray-100"
                }`}
              >
                {mode}
              </button>
            ))}
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="border border-border rounded-xl px-3 py-1.5 text-xs font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button
              onClick={fetchSkips}
              disabled={loading}
              className="p-2 bg-gray-100 hover:bg-gray-200 rounded-xl text-foreground"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-primary" : ""}`} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16 text-muted-foreground text-sm font-subheading">
            <RefreshCw className="w-6 h-6 animate-spin text-primary mr-2" /> Loading skipped meals...
          </div>
        ) : skippedMeals.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground space-y-2">
            <AlertCircle className="w-8 h-8 mx-auto text-gray-300" />
            <p className="font-bold text-foreground">No meals skipped in this {rangeFilter} window.</p>
            <p className="text-xs">All scheduled meals are expected to be prepared and delivered.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground font-subheading font-bold">
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Contact</th>
                  <th className="py-3 px-3">Meal Type</th>
                  <th className="py-3 px-3">Plan Name</th>
                  <th className="py-3 px-3">Skip Reason</th>
                  <th className="py-3 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-subheading">
                {skippedMeals.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-50/80 transition-colors">
                    <td className="py-3 px-3 font-bold text-foreground whitespace-nowrap">{m.scheduledDate}</td>
                    <td className="py-3 px-3 font-bold text-foreground">{m.customerName}</td>
                    <td className="py-3 px-3 text-muted-foreground">{m.customerPhone || "—"}</td>
                    <td className="py-3 px-3 font-bold capitalize">
                      <span className={m.mealType === "dinner" ? "text-indigo-600" : "text-amber-700"}>
                        {m.mealType === "dinner" ? "🍽️ Dinner" : "🍱 Lunch"}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-foreground">{m.planName}</td>
                    <td className="py-3 px-3 text-muted-foreground">
                      {m.skipReason ? <span className="text-foreground italic">&quot;{m.skipReason}&quot;</span> : "No reason"}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2.5 py-1 bg-amber-100 text-amber-900 font-bold rounded-full text-[11px] whitespace-nowrap">
                        🟡 Skipped
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
