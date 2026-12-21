"use client";

import { Plus, Trash2, ToggleLeft, ToggleRight, RotateCcw, CreditCard } from "lucide-react";
import { CURRENT_PLANS_SCHEMA_VERSION, DEFAULT_SUBSCRIPTION_PLANS, normalizeLiveSiteData } from "@/lib/plans";
import toast from "react-hot-toast";

export function SubscriptionPlansTab({
  data,
  setData,
}: {
  data: any;
  setData: (fn: (prev: any) => any) => void;
}) {
  const normalized = normalizeLiveSiteData(data);
  const plans: any[] = Array.isArray(normalized?.subscriptionPlans)
    ? normalized.subscriptionPlans
    : DEFAULT_SUBSCRIPTION_PLANS;

  const updatePlanField = (idx: number, key: string, val: any) => {
    setData((d: any) => {
      const base = normalizeLiveSiteData(d);
      const current = [...(base?.subscriptionPlans || DEFAULT_SUBSCRIPTION_PLANS)];
      current[idx] = { ...current[idx], [key]: val };
      return { ...d, subscriptionPlans: current, plansSeedVersion: CURRENT_PLANS_SCHEMA_VERSION };
    });
  };

  const addNewPlan = () => {
    const newPlan = {
      id: `plan-custom-${Date.now()}`,
      name: "New Custom Plan",
      price: 1500,
      duration: "30 Days (15 Meals)",
      totalMeals: 15,
      lunchMeals: 15,
      dinnerMeals: 0,
      breakfastMeals: 0,
      validityDays: 30,
      mealType: "lunch",
      basePlan: "custom",
      isMealBased: true,
      allowBreakfastAddon: true,
      recommended: false,
      isActive: true,
      savings: "",
      features: ["15 Homemade Meals", "30 Days Full Validity", "Free Delivery within 4 KM"],
    };
    setData((d: any) => {
      const base = normalizeLiveSiteData(d);
      const current = [...(base?.subscriptionPlans || DEFAULT_SUBSCRIPTION_PLANS)];
      return { ...d, subscriptionPlans: [...current, newPlan], plansSeedVersion: CURRENT_PLANS_SCHEMA_VERSION };
    });
  };

  const removePlan = (idx: number) => {
    setData((d: any) => {
      const base = normalizeLiveSiteData(d);
      const current = [...(base?.subscriptionPlans || DEFAULT_SUBSCRIPTION_PLANS)];
      return {
        ...d,
        subscriptionPlans: current.filter((_: any, i: number) => i !== idx),
        plansSeedVersion: CURRENT_PLANS_SCHEMA_VERSION,
      };
    });
  };

  const loadDefaults = () => {
    setData((d: any) => ({
      ...d,
      subscriptionPlans: [...DEFAULT_SUBSCRIPTION_PLANS],
      plansSeedVersion: CURRENT_PLANS_SCHEMA_VERSION,
    }));
    toast.success("Loaded canonical plans (incl. Basic 12 Meals ₹1,080). Click Save Changes to persist!");
  };

  return (
    <div className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary" /> Manage Subscription Plans ({plans.length})
          </h2>
          <p className="text-xs text-muted-foreground font-subheading mt-0.5">
            Add, edit, disable, or remove subscription plans shown on <code className="bg-gray-100 px-1 rounded">/subscription</code> &amp; Offline Subscribers. Click <strong>Save Changes</strong> to publish.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDefaults}
            className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-foreground px-3 py-2 rounded-xl text-xs font-bold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Load Defaults
          </button>
          <button
            type="button"
            onClick={addNewPlan}
            className="flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-primary/90 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Subscription Plan
          </button>
        </div>
      </div>

      <div className="space-y-5">
        {plans.map((plan: any, idx: number) => (
          <div
            key={plan.id}
            className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${
              plan.isActive === false ? "bg-gray-100/70 border-gray-300 opacity-80" : "bg-gray-50/70 border-border"
            }`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Plan Name *</label>
                <input
                  type="text"
                  value={plan.name || ""}
                  onChange={(e) => updatePlanField(idx, "name", e.target.value)}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Price (₹) *</label>
                <input
                  type="number"
                  value={plan.price ?? 0}
                  onChange={(e) => updatePlanField(idx, "price", Number(e.target.value))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white text-primary"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Total Meals *</label>
                <input
                  type="number"
                  min={1}
                  value={plan.totalMeals ?? 26}
                  onChange={(e) => updatePlanField(idx, "totalMeals", Number(e.target.value))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Validity Days *</label>
                <input
                  type="number"
                  min={1}
                  value={plan.validityDays ?? 56}
                  onChange={(e) => updatePlanField(idx, "validityDays", Number(e.target.value))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Duration Display Label</label>
                <input
                  type="text"
                  value={plan.duration || ""}
                  onChange={(e) => updatePlanField(idx, "duration", e.target.value)}
                  placeholder="e.g. 20 Days (12 Meals)"
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Meal Slot Type</label>
                <select
                  value={plan.mealType || "lunch"}
                  onChange={(e) => updatePlanField(idx, "mealType", e.target.value)}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white"
                >
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="both">Both (Lunch + Dinner)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Base Category</label>
                <select
                  value={plan.basePlan || "custom"}
                  onChange={(e) => updatePlanField(idx, "basePlan", e.target.value)}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white"
                >
                  <option value="basic">Basic</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="lunch_and_dinner">Lunch &amp; Dinner</option>
                  <option value="full">Complete (All 3 Meals)</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-foreground mb-1">Badge / Savings Label</label>
                <input
                  type="text"
                  value={plan.savings || ""}
                  onChange={(e) => updatePlanField(idx, "savings", e.target.value)}
                  placeholder="e.g. ₹90/meal or ₹400"
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-foreground mb-1">Plan Features (one per line)</label>
              <textarea
                rows={3}
                value={(plan.features || []).join("\n")}
                onChange={(e) => updatePlanField(idx, "features", e.target.value.split("\n"))}
                className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => updatePlanField(idx, "isActive", plan.isActive === false ? true : false)}
                  className="flex items-center gap-1.5 text-xs font-bold"
                >
                  {plan.isActive !== false ? <ToggleRight className="w-6 h-6 text-emerald-600" /> : <ToggleLeft className="w-6 h-6 text-gray-400" />}
                  <span>{plan.isActive !== false ? "Visible on Website" : "Hidden"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => updatePlanField(idx, "recommended", !plan.recommended)}
                  className="flex items-center gap-1.5 text-xs font-bold"
                >
                  {plan.recommended ? <ToggleRight className="w-6 h-6 text-primary" /> : <ToggleLeft className="w-6 h-6 text-gray-400" />}
                  <span>Best Value Badge</span>
                </button>

                <button
                  type="button"
                  onClick={() => updatePlanField(idx, "allowBreakfastAddon", plan.allowBreakfastAddon === false ? true : false)}
                  className="flex items-center gap-1.5 text-xs font-bold"
                >
                  {plan.allowBreakfastAddon !== false ? <ToggleRight className="w-6 h-6 text-amber-600" /> : <ToggleLeft className="w-6 h-6 text-gray-400" />}
                  <span>Allow Breakfast Add-on</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => removePlan(idx)}
                className="inline-flex items-center gap-1 text-red-600 hover:underline text-xs font-bold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Plan
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
