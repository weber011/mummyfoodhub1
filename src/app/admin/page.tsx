"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LogOut, Save, Plus, Trash2, Edit2, ChevronDown, ChevronUp,
  Menu, Settings, ShoppingBag, Home, CreditCard, Phone, Eye, EyeOff,
  CheckCircle, AlertCircle, Loader2, ToggleLeft, ToggleRight, X, Upload, ImageIcon, Bell, Search, Filter,
  Calendar, MapPin, Clock, Send, Utensils, Check, UserPlus, ListOrdered, History, RefreshCw
} from "lucide-react";

import { TodayMealsTab } from "@/components/admin/TodayMealsTab";
import { FoodPrepTab } from "@/components/admin/FoodPrepTab";
import { SkippedMealsTab } from "@/components/admin/SkippedMealsTab";
import { MealSettingsTab } from "@/components/admin/MealSettingsTab";
import { EmailAndTermsTab } from "@/components/admin/EmailAndTermsTab";
import { SubscriptionPlansTab } from "@/components/admin/SubscriptionPlansTab";
import { SECTOR_OPTIONS } from "@/lib/delivery-locations";
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  MAX_MONTHLY_SPECIAL_MEAL_EDITS,
  getCanonicalPlans,
  isWithinDeliveredEditWindow,
} from "@/lib/plans";
import { addDaysToIstDate, getIstDateStringToday } from "@/lib/delivery-timing";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/types";

const TABS = [
  { id: "orders", label: "Orders", icon: ShoppingBag },
  { id: "customersubs", label: "Customer Subs", icon: CreditCard },
  { id: "subrequests", label: "Sub Requests", icon: Bell },
  { id: "todaymeals", label: "Today's Meals", icon: Utensils },
  { id: "foodprep", label: "Food Prep", icon: ListOrdered },
  { id: "skippedmeals", label: "Leaves & Skips", icon: AlertCircle },
  { id: "users", label: "Customers", icon: Menu },
  { id: "menu", label: "Daily Menu & Mail", icon: Menu },
  { id: "subscription", label: "Plans Setup", icon: CreditCard },
  { id: "emailterms", label: "Emails & T&C", icon: Send },
  { id: "mealsettings", label: "Meal Timing", icon: Settings },
  { id: "coupons", label: "Coupons", icon: Settings },
  { id: "catalog", label: "Catalog", icon: Menu },
  { id: "categories", label: "Categories", icon: Home },
  { id: "hero", label: "Hero", icon: Home },
  { id: "orderform", label: "Order Form", icon: ShoppingBag },
  { id: "settings", label: "Site Settings", icon: Settings },
];

type SiteData = any;

export default function AdminPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("orders");
  const [data, setData] = useState<SiteData>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [creds, setCreds] = useState({ u: "", p: "" });

  // Upgraded states
  const [orders, setOrders] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [customerSubs, setCustomerSubs] = useState<any[]>([]);
  const [subRequests, setSubRequests] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [loadingSubRequests, setLoadingSubRequests] = useState(false);

  // Delivery & Offline Subs Management States
  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const [submittingOffline, setSubmittingOffline] = useState(false);
  const [offlineForm, setOfflineForm] = useState({
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    planId: "",
    mealSlot: "lunch" as "lunch" | "dinner",
    basePlan: "lunch" as "basic" | "lunch" | "dinner" | "lunch_and_dinner" | "full" | "complete" | "custom",
    hasBreakfastAddon: false,
    startDate: new Date().toISOString().split("T")[0],
    paymentStatus: "paid",
    paymentMethod: "Cash",
    utr: "",
    address: "",
    sector: "106",
    landmark: "",
    deliveryType: "Office Gate",
    deliveryTime: "Lunch (12:30 - 2 PM)",
    notes: "",
    separateAddresses: false,
    breakfastDelivery: {
      address: "",
      sector: "106",
      landmark: "",
      deliveryType: "Doorstep",
      deliveryTime: "Morning (9:00 - 10:00 AM)",
      notes: "",
    },
    lunchDelivery: {
      address: "",
      sector: "106",
      landmark: "",
      deliveryType: "Office Gate",
      deliveryTime: "Lunch (12:30 - 2:00 PM)",
      notes: "",
    },
    dinnerDelivery: {
      address: "",
      sector: "106",
      landmark: "",
      deliveryType: "Doorstep",
      deliveryTime: "Dinner (8:00 - 9:30 PM)",
      notes: "",
    },
  });

  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [submittingDelivery, setSubmittingDelivery] = useState(false);
  const [activeSubForDelivery, setActiveSubForDelivery] = useState<any>(null);
  const [deliveryForm, setDeliveryForm] = useState({
    date: new Date().toISOString().split("T")[0],
    mealType: "all" as "all" | "breakfast" | "lunch" | "dinner",
    status: "delivered",
    quantity: 1,
    notes: "",
    notifyCustomer: true
  });

  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [deliveryLogsBySub, setDeliveryLogsBySub] = useState<Record<string, any[]>>({});
  const [loadingLogsSubId, setLoadingLogsSubId] = useState<string | null>(null);

  // Orders Filters
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [orderPeriodFilter, setOrderPeriodFilter] = useState<"daily" | "weekly" | "monthly" | "all">("daily");
  const [orderDateAnchor, setOrderDateAnchor] = useState<string>(() => getIstDateStringToday());
  const [orderPage, setOrderPage] = useState<number>(1);
  const [orderSearch, setOrderSearch] = useState("");
  const [newOrdersCount, setNewOrdersCount] = useState(0);

  // Customer Subscriptions Period, Monthly Filters, Pagination & Daily Ticking State
  const todayIstStr = getIstDateStringToday();
  const [subPeriodMode, setSubPeriodMode] = useState<"daily" | "weekly" | "monthly" | "all">("monthly");
  const [subMonthFilter, setSubMonthFilter] = useState<string>(todayIstStr.slice(0, 7));
  const [subMonthMode, setSubMonthMode] = useState<"active_in" | "started_in">("active_in");
  const [subStatusFilter, setSubStatusFilter] = useState<string>("all");
  const [subPlanFilter, setSubPlanFilter] = useState<string>("all");
  const [subSearch, setSubSearch] = useState<string>("");
  const [subPage, setSubPage] = useState<number>(1);
  const [trackingDate, setTrackingDate] = useState<string>(todayIstStr);
  const [updatingSlotKey, setUpdatingSlotKey] = useState<string | null>(null);

  // Users Period & Monthly Filter State
  const [userPeriodFilter, setUserPeriodFilter] = useState<"daily" | "weekly" | "monthly" | "all">("monthly");
  const [userMonthFilter, setUserMonthFilter] = useState<string>("all");
  const [userSearch, setUserSearch] = useState<string>("");
  const [userPage, setUserPage] = useState<number>(1);

  // Admin Edit Modals (Order Customer Details, User Account, Customer Subscription)
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [savingOrderEdit, setSavingOrderEdit] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [editingSub, setEditingSub] = useState<any>(null);
  const [savingSubEdit, setSavingSubEdit] = useState(false);

  // Daily Menu Email Broadcast & Thali Selections State
  const [menuEmailAudience, setMenuEmailAudience] = useState<"subscribers" | "all">("subscribers");
  const [sendingMenuEmail, setSendingMenuEmail] = useState<"lunch" | "dinner" | null>(null);
  const [menuEmailMsg, setMenuEmailMsg] = useState<string>("");
  const [thaliSelections, setThaliSelections] = useState<any[]>([]);
  const [loadingThaliSelections, setLoadingThaliSelections] = useState<boolean>(false);

  // Load data on mount
  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/admin");
      const json = await res.json();
      setData(json);
    } catch {
      setSaveMsg({ type: "error", text: "Failed to load site data." });
    }
  }, []);

  const fetchOrders = useCallback(async (u: string, p: string, bg = false) => {
    if (!bg) setLoadingOrders(true);
    try {
      const q = new URLSearchParams();
      if (orderStatusFilter !== 'all') q.set('status', orderStatusFilter);
      if (orderSearch) q.set('search', orderSearch);

      const res = await fetch(`/api/admin/orders?${q.toString()}`, {
        headers: { 'Authorization': 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') }
      });
      const json = await res.json();
      if (json.orders) {
        setOrders(json.orders);
        const pending = json.orders.filter((o: any) => o.status === 'pending').length;
        setNewOrdersCount(pending);
      }
    } catch {}
    if (!bg) setLoadingOrders(false);
  }, [orderStatusFilter, orderSearch]);

  const fetchSubRequests = useCallback(async (u: string, p: string) => {
    setLoadingSubRequests(true);
    try {
      const res = await fetch("/api/admin/subscription-requests", {
        headers: { 'Authorization': 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') }
      });
      const json = await res.json();
      if (json.requests) setSubRequests(json.requests);
    } catch {}
    setLoadingSubRequests(false);
  }, []);

  const handleApproveOrder = async (orderId: string) => {
    if (!window.confirm("Approve this order and send confirmation email to customer?")) return;
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({ orderId, action: 'approve' })
      });
      if (res.ok) {
        fetchOrders(creds.u, creds.p, true);
        alert("Order approved successfully!");
      }
    } catch (e) {
      alert("Failed to approve order.");
    }
  };

  const handleStatusChange = async (orderId: string, newStatus: string) => {
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({ orderId, status: newStatus })
      });
      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Failed to update order status.");
        fetchOrders(creds.u, creds.p, true);
        return;
      }
      if (json.order) {
        setOrders(prev => prev.map(o => o.id === orderId ? json.order : o));
      } else {
        fetchOrders(creds.u, creds.p, true);
      }
    } catch (e) {
      alert("Failed to update status.");
      fetchOrders(creds.u, creds.p, true);
    }
  };

  const handleSaveOrderEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    setSavingOrderEdit(true);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Basic " + Buffer.from(`${creds.u}:${creds.p}`).toString("base64"),
        },
        body: JSON.stringify({
          orderId: editingOrder.id,
          action: "edit_details",
          customerDetails: {
            customerName: editingOrder.customerName,
            customerEmail: editingOrder.customerEmail,
            customerPhone: editingOrder.customerPhone,
            address: editingOrder.address,
            sector: editingOrder.sector,
            landmark: editingOrder.landmark,
            notes: editingOrder.notes,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update order details");
      setOrders(prev => prev.map(o => (o.id === editingOrder.id ? json.order : o)));
      setEditingOrder(null);
      alert("Order customer/delivery details updated!");
    } catch (err: any) {
      alert(err.message || "Error updating order details.");
    } finally {
      setSavingOrderEdit(false);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUserEdit(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Basic " + Buffer.from(`${creds.u}:${creds.p}`).toString("base64"),
        },
        body: JSON.stringify({
          userId: editingUser.id,
          updates: {
            name: editingUser.name,
            email: editingUser.email,
            phone: editingUser.phone,
            address: editingUser.address,
            sector: editingUser.sector,
            landmark: editingUser.landmark,
            deliveryType: editingUser.deliveryType,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update user");
      setUsers(prev => prev.map(u => (u.id === editingUser.id ? json.user : u)));
      fetchCustomerSubs(creds.u, creds.p);
      setEditingUser(null);
      alert("Customer details updated successfully!");
    } catch (err: any) {
      alert(err.message || "Error updating customer details.");
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleSaveSubEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    setSavingSubEdit(true);
    try {
      const res = await fetch("/api/admin/subscriptions", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Basic " + Buffer.from(`${creds.u}:${creds.p}`).toString("base64"),
        },
        body: JSON.stringify({
          id: editingSub.id,
          updates: {
            customerName: editingSub.customerName,
            customerEmail: editingSub.customerEmail,
            customerPhone: editingSub.customerPhone,
            address: editingSub.address,
            sector: editingSub.sector,
            landmark: editingSub.landmark,
            planName: editingSub.planName,
            planPrice: Number(editingSub.planPrice || 0),
            startDate: editingSub.startDate,
            endDate: editingSub.endDate,
            validityDays: Number(editingSub.validityDays || 60),
            totalMeals: Number(editingSub.totalMeals || 0),
            usedMeals: Number(editingSub.usedMeals || 0),
            status: editingSub.status,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update subscription");
      setCustomerSubs(prev => prev.map(s => (s.id === editingSub.id ? json.subscription : s)));
      fetchUsers(creds.u, creds.p);
      setEditingSub(null);
      alert("Subscriber & plan details updated!");
    } catch (err: any) {
      alert(err.message || "Error updating subscription.");
    } finally {
      setSavingSubEdit(false);
    }
  };

  const handleApproveSubRequest = async (requestId: string) => {
    if (!window.confirm("Approve this subscription request and activate the customer's plan?")) return;
    try {
      const res = await fetch("/api/admin/subscription-requests", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({ requestId, action: 'approve' })
      });
      if (res.ok) {
        alert("Subscription activated successfully! Customer notified via email.");
        fetchSubRequests(creds.u, creds.p);
        fetchCustomerSubs(creds.u, creds.p);
      }
    } catch (e) {
      alert("Failed to approve subscription request.");
    }
  };

  const handleRejectSubRequest = async (requestId: string) => {
    if (!window.confirm("Reject this subscription request?")) return;
    try {
      const res = await fetch("/api/admin/subscription-requests", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({ requestId, action: 'reject' })
      });
      if (res.ok) {
        alert("Subscription request rejected.");
        fetchSubRequests(creds.u, creds.p);
      }
    } catch (e) {
      alert("Failed to reject subscription request.");
    }
  };

  const handleAddOfflineSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offlineForm.customerName || !offlineForm.customerPhone) {
      alert("Please enter customer name and phone number.");
      return;
    }
    if (!offlineForm.separateAddresses && !offlineForm.address) {
      alert("Please enter customer delivery address.");
      return;
    }
    if (offlineForm.separateAddresses) {
      const isFull = offlineForm.basePlan === "full";
      const hasBreakfast = isFull || offlineForm.hasBreakfastAddon;
      const hasLunch = isFull || offlineForm.basePlan !== "dinner";
      const hasDinner = isFull || offlineForm.basePlan !== "lunch";

      if (hasBreakfast && !offlineForm.breakfastDelivery.address.trim()) {
        alert("Please enter Breakfast delivery address.");
        return;
      }
      if (hasLunch && !offlineForm.lunchDelivery.address.trim()) {
        alert("Please enter Lunch delivery address.");
        return;
      }
      if (hasDinner && !offlineForm.dinnerDelivery.address.trim()) {
        alert("Please enter Dinner delivery address.");
        return;
      }
    }
    setSubmittingOffline(true);
    try {
      const res = await fetch("/api/admin/subscriptions/offline", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify(offlineForm)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add offline subscriber");
      alert("Offline subscriber added successfully!");
      setShowOfflineModal(false);
      fetchCustomerSubs(creds.u, creds.p);
    } catch (err: any) {
      alert(err.message || "Error adding subscriber.");
    } finally {
      setSubmittingOffline(false);
    }
  };

  const handleLogDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubForDelivery) return;
    setSubmittingDelivery(true);
    try {
      const res = await fetch("/api/admin/subscriptions/delivery", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({
          subscriptionId: activeSubForDelivery.id,
          userId: activeSubForDelivery.userId,
          date: deliveryForm.date,
          mealType: deliveryForm.mealType,
          status: deliveryForm.status,
          quantity: deliveryForm.quantity || 1,
          notes: deliveryForm.notes,
          notifyCustomer: deliveryForm.notifyCustomer
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to log delivery");
      alert(`Delivery for ${deliveryForm.mealType === 'all' ? 'All Meals' : deliveryForm.mealType.toUpperCase()} logged successfully!`);
      setShowDeliveryModal(false);
      fetchCustomerSubs(creds.u, creds.p);
      // Refresh logs for this subscription if expanded
      fetchSubDeliveryLogs(activeSubForDelivery.id);
    } catch (err: any) {
      alert(err.message || "Error logging delivery.");
    } finally {
      setSubmittingDelivery(false);
    }
  };

  const handleQuickMealDelivery = async (sub: any, mealType: 'breakfast' | 'lunch' | 'dinner', status: 'delivered' | 'skipped' = 'delivered') => {
    const today = trackingDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const confirmMsg = `Mark ${mealType.toUpperCase()} as ${status.toUpperCase()} for ${sub.customerName || sub.planName} on ${today}?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await fetch("/api/admin/subscriptions/delivery", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({
          subscriptionId: sub.id,
          userId: sub.userId,
          date: today,
          mealType,
          status,
          notes: `Quick mark ${status} by admin`,
          notifyCustomer: Boolean(sub.customerEmail)
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to log delivery");
      alert(`✅ ${mealType.toUpperCase()} marked as ${status} successfully!`);
      fetchCustomerSubs(creds.u, creds.p);
      fetchSubDeliveryLogs(sub.id);
    } catch (err: any) {
      alert(err.message || "Error logging meal.");
    }
  };

  const handleSetMealSlotCount = async (
    sub: any,
    mealType: 'breakfast' | 'lunch' | 'dinner',
    newCount: number
  ) => {
    const clamped = Math.max(0, Math.min(20, newCount));
    const slotKey = `${sub.id}:${mealType}`;
    setUpdatingSlotKey(slotKey);
    try {
      const res = await fetch("/api/admin/subscriptions/delivery", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({
          action: "set_slot_count",
          subscriptionId: sub.id,
          userId: sub.userId,
          date: trackingDate,
          mealType,
          count: clamped,
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update meal count");
      if (json.subscription) {
        setCustomerSubs(prev => prev.map(s => (s.id === sub.id ? json.subscription : s)));
      }
      if (expandedSubId === sub.id) {
        fetchSubDeliveryLogs(sub.id);
      }
    } catch (err: any) {
      alert(err.message || "Error updating meal count.");
    } finally {
      setUpdatingSlotKey(null);
    }
  };

  const fetchThaliSelections = useCallback(async (u: string, p: string) => {
    setLoadingThaliSelections(true);
    try {
      const dateStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const res = await fetch(`/api/thali-selection?admin=1&date=${dateStr}`, {
        headers: { 'Authorization': 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') }
      });
      const json = await res.json();
      if (json.selections) setThaliSelections(json.selections);
    } catch {}
    setLoadingThaliSelections(false);
  }, []);

  const handlePushDailyMenuEmail = async (mealType: 'lunch' | 'dinner') => {
    setSendingMenuEmail(mealType);
    setMenuEmailMsg("");
    try {
      const res = await fetch("/api/admin/daily-menu-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64')
        },
        body: JSON.stringify({
          mealType,
          audience: menuEmailAudience,
          date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send menu emails");
      setMenuEmailMsg(`✅ Sent ${mealType.toUpperCase()} menu email to ${json.sentCount} customer(s)!`);
    } catch (err: any) {
      setMenuEmailMsg(`❌ ${err.message || "Failed to send menu email"}`);
    } finally {
      setSendingMenuEmail(null);
    }
  };

  const fetchSubDeliveryLogs = async (subId: string) => {
    setLoadingLogsSubId(subId);
    try {
      const res = await fetch(`/api/admin/subscriptions/delivery?subscriptionId=${subId}`, {
        headers: { 'Authorization': 'Basic ' + Buffer.from(`${creds.u}:${creds.p}`).toString('base64') }
      });
      const json = await res.json();
      if (json.deliveries) {
        setDeliveryLogsBySub(prev => ({ ...prev, [subId]: json.deliveries }));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingLogsSubId(null);
    }
  };

  const toggleSubDeliveryLogs = (subId: string) => {
    if (expandedSubId === subId) {
      setExpandedSubId(null);
    } else {
      setExpandedSubId(subId);
      if (!deliveryLogsBySub[subId]) {
        fetchSubDeliveryLogs(subId);
      }
    }
  };

  const fetchUsers = async (u: string, p: string) => {
    setLoadingUsers(true);
    try {
      const res = await fetch("/api/admin/users", {
        headers: { 'Authorization': 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') }
      });
      const json = await res.json();
      if (json.users) setUsers(json.users);
    } catch {}
    setLoadingUsers(false);
  };

  const fetchCustomerSubs = async (u: string, p: string) => {
    setLoadingSubs(true);
    try {
      const res = await fetch("/api/admin/subscriptions", {
        headers: { 'Authorization': 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') }
      });
      const json = await res.json();
      if (json.subscriptions) setCustomerSubs(json.subscriptions);
    } catch {}
    setLoadingSubs(false);
  };

  useEffect(() => {
    const saved = sessionStorage.getItem("admin_auth");
    if (saved) {
      const { u, p } = JSON.parse(saved);
      setCreds({ u, p });
      setLoggedIn(true);
      loadData();
      fetchOrders(u, p);
      fetchUsers(u, p);
      fetchCustomerSubs(u, p);
      fetchSubRequests(u, p);
      fetchThaliSelections(u, p);
    }
  }, [loadData, fetchThaliSelections]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", username, password }),
      });
      const json = await res.json();
      if (json.success) {
        sessionStorage.setItem("admin_auth", JSON.stringify({ u: username, p: password }));
        setCreds({ u: username, p: password });
        setLoggedIn(true);
        loadData();
        fetchOrders(username, password);
        fetchUsers(username, password);
        fetchCustomerSubs(username, password);
        fetchSubRequests(username, password);
        fetchThaliSelections(username, password);
      } else {
        setLoginError("Invalid username or password.");
      }
    } catch {
      setLoginError("Connection error. Please try again.");
    }
    setLoginLoading(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      // Update menuDate to current date in IST when saving
      const istDateStr = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      const currentData = {
        ...data,
        settings: {
          ...data.settings,
          menuDate: istDateStr
        }
      };

      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", data: currentData, username: creds.u, password: creds.p }),
      });
      const json = await res.json();
      if (json.success) {
        setSaveMsg({ type: "success", text: "Saved! Changes will be live in ~2 minutes." });
      } else {
        setSaveMsg({ type: "error", text: "Failed to save. Please try again." });
      }
    } catch {
      setSaveMsg({ type: "error", text: "Connection error." });
    }
    setSaving(false);
    setTimeout(() => setSaveMsg(null), 5000);
  };

  const handleLogout = () => {
    sessionStorage.removeItem("admin_auth");
    setLoggedIn(false);
    setUsername("");
    setPassword("");
    setData(null);
  };

  // Login Screen
  if (!loggedIn) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-red-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-md border border-orange-100"
        >
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Settings className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-2xl font-heading font-bold text-foreground">Admin Dashboard</h1>
            <p className="text-muted-foreground font-subheading text-sm mt-1">Mummy Food Hub</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-subheading font-medium text-foreground mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full border border-border rounded-xl px-4 py-3 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-subheading font-medium text-foreground mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full border border-border rounded-xl px-4 py-3 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30 pr-12"
                  required
                />
                <button type="button" onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {loginError && (
              <p className="text-red-500 text-sm font-subheading flex items-center gap-2">
                <AlertCircle className="w-4 h-4" /> {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-primary text-white font-subheading font-bold py-3 rounded-xl hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
            >
              {loginLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loginLoading ? "Logging in..." : "Login to Dashboard"}
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top Bar */}
      <div className="bg-white border-b border-border sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <span className="text-white text-xs font-bold">MF</span>
            </div>
            <div>
              <h1 className="font-heading font-bold text-foreground text-sm">Admin Dashboard</h1>
              <p className="text-xs text-muted-foreground font-subheading">Mummy Food Hub</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {saveMsg && (
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className={`flex items-center gap-2 text-sm font-subheading px-3 py-1.5 rounded-lg ${
                  saveMsg.type === "success" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
                }`}
              >
                {saveMsg.type === "success" ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                {saveMsg.text}
              </motion.div>
            )}
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg text-sm font-subheading font-bold hover:bg-primary/90 transition-colors"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? "Saving..." : "Save Changes"}
            </button>
            <button type='button' onClick={handleLogout} className="flex items-center gap-2 text-muted-foreground hover:text-foreground text-sm font-subheading px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors">
              <LogOut className="w-4 h-4" /> Logout
            </button>
          </div>
        </div>
        {/* Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex gap-1 overflow-x-auto scrollbar-none pb-0">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-subheading font-medium whitespace-nowrap border-b-2 transition-all ${
                activeTab === tab.id
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              {tab.id === 'orders' && newOrdersCount > 0 && (
                <span className="bg-red-500 text-white text-[10px] px-1.5 rounded-full font-bold">{newOrdersCount}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 py-8">
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>

            {/* ── TODAY'S MEALS TAB ── */}
            {activeTab === "todaymeals" && <TodayMealsTab creds={creds} />}

            {/* ── FOOD PREP REPORT TAB ── */}
            {activeTab === "foodprep" && <FoodPrepTab creds={creds} />}

            {/* ── SKIPPED MEALS TAB ── */}
            {activeTab === "skippedmeals" && <SkippedMealsTab creds={creds} />}

            {/* ── MEAL SETTINGS TAB ── */}
            {activeTab === "mealsettings" && <MealSettingsTab creds={creds} />}

            {/* ── UPGRADED ORDERS TAB ── */}
            {activeTab === "orders" && (() => {
              const weekStartStr = addDaysToIstDate(orderDateAnchor, -6);
              const monthPrefix = orderDateAnchor.slice(0, 7);

              const filteredOrders = orders.filter((order: any) => {
                const istOrderDate = order.scheduledDate || new Date(order.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
                const createdIstDate = new Date(order.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
                const refDate = createdIstDate || istOrderDate;
                if (orderPeriodFilter === "daily" && refDate !== orderDateAnchor) return false;
                if (orderPeriodFilter === "weekly" && (refDate < weekStartStr || refDate > orderDateAnchor)) return false;
                if (orderPeriodFilter === "monthly" && !refDate.startsWith(monthPrefix)) return false;
                return true;
              });

              const ORDER_PAGE_SIZE = 10;
              const orderTotalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDER_PAGE_SIZE));
              const safeOrderPage = Math.min(orderPage, orderTotalPages);
              const pagedOrders = filteredOrders.slice((safeOrderPage - 1) * ORDER_PAGE_SIZE, safeOrderPage * ORDER_PAGE_SIZE);

              return (
              <div className="bg-white rounded-2xl border border-border shadow-sm">
                <div className="p-5 sm:p-6 border-b border-border space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                    <div>
                      <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2 flex-wrap">
                        📦 Received Orders ({filteredOrders.length} / {orders.length})
                        {newOrdersCount > 0 && <span className="bg-red-500 text-white text-xs px-2 py-0.5 rounded-full animate-pulse">🔔 {newOrdersCount} Pending</span>}
                      </h2>
                      <p className="text-xs text-muted-foreground font-subheading mt-0.5">
                        Filtered by Daily / Weekly / Monthly view • Delivered status locks cleanly after 2 hours
                      </p>
                    </div>
                    <button onClick={() => fetchOrders(creds.u, creds.p)} className="text-primary text-sm font-bold hover:underline self-start sm:self-auto flex items-center gap-1">
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>

                  {/* Daily / Weekly / Monthly / All Tabs */}
                  <div className="flex flex-wrap items-center gap-2 bg-gray-50 p-3 rounded-xl border border-border">
                    <span className="text-[11px] font-bold uppercase text-muted-foreground mr-1">View:</span>
                    {(["daily", "weekly", "monthly", "all"] as const).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => { setOrderPeriodFilter(period); setOrderPage(1); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                          orderPeriodFilter === period
                            ? "bg-primary text-white shadow-xs"
                            : "bg-white border border-border text-foreground hover:bg-gray-100"
                        }`}
                      >
                        {period === "all" ? "All Time" : period}
                      </button>
                    ))}
                    {orderPeriodFilter !== "all" && (
                      <input
                        type="date"
                        value={orderDateAnchor}
                        onChange={(e) => { setOrderDateAnchor(e.target.value); setOrderPage(1); }}
                        className="ml-auto border border-border rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white"
                      />
                    )}
                  </div>
                  
                  <div className="flex flex-col md:flex-row gap-3">
                    <div className="flex-1 relative">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input 
                        type="text" 
                        placeholder="Search order number, name, phone..." 
                        className="w-full pl-9 pr-4 py-2 border border-border rounded-xl text-xs sm:text-sm"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        onBlur={() => { setOrderPage(1); fetchOrders(creds.u, creds.p); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { setOrderPage(1); fetchOrders(creds.u, creds.p); } }}
                      />
                    </div>
                    <div className="w-full md:w-52 relative">
                      <Filter className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <select 
                        className="w-full pl-9 pr-4 py-2 border border-border rounded-xl text-xs sm:text-sm appearance-none bg-white font-bold"
                        value={orderStatusFilter}
                        onChange={(e) => {
                          setOrderStatusFilter(e.target.value);
                          setOrderPage(1);
                          setTimeout(() => fetchOrders(creds.u, creds.p), 50);
                        }}
                      >
                        <option value="all">All Statuses</option>
                        <option value="pending">Pending Approval</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="preparing">Preparing</option>
                        <option value="out_for_delivery">Out for Delivery</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>
                  </div>
                </div>

                {loadingOrders ? (
                  <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
                ) : (
                  <div className="divide-y divide-border">
                    {pagedOrders.length === 0 ? <p className="text-center text-muted-foreground py-20 text-sm">No orders found in this {orderPeriodFilter} view.</p> : null}
                    {pagedOrders.map(order => {
                      const deliveredWin = order.status === "delivered"
                        ? isWithinDeliveredEditWindow(order.deliveredAt || order.updatedAt)
                        : { editable: true, minutesRemaining: 120 };
                      const isLockedDelivered = order.status === "delivered" && !deliveredWin.editable;

                      return (
                      <div key={order.id} className={`p-5 sm:p-6 hover:bg-gray-50 transition-colors ${order.status === 'pending' ? 'bg-yellow-50/30' : ''}`}>
                        <div className="flex flex-col md:flex-row justify-between gap-4">
                          
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap mb-2">
                              <span className="font-bold text-lg font-heading">{order.orderNumber || `Order #${order.id.slice(-8).toUpperCase()}`}</span>
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                                order.status === 'pending' ? 'bg-yellow-100 text-yellow-700 border border-yellow-200' :
                                order.status === 'confirmed' ? 'bg-blue-100 text-blue-700 border border-blue-200' :
                                order.status === 'preparing' ? 'bg-orange-100 text-orange-700 border border-orange-200' :
                                order.status === 'out_for_delivery' ? 'bg-purple-100 text-purple-700 border border-purple-200' :
                                order.status === 'delivered' ? 'bg-green-100 text-green-700 border border-green-200' :
                                'bg-red-100 text-red-700 border border-red-200'
                              }`}>
                                {ORDER_STATUS_LABELS[order.status as OrderStatus] || (order.status === 'pending' ? 'Pending Approval' : order.status)}
                              </span>
                              {order.advanceHalfDeliveryApplied && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  ⏰ 12h+ Advance (50% OFF Delivery)
                                </span>
                              )}
                              {order.status === "delivered" && (
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isLockedDelivered
                                    ? "bg-gray-200 text-gray-700 border-gray-300"
                                    : "bg-amber-100 text-amber-800 border-amber-300"
                                }`}>
                                  {isLockedDelivered
                                    ? "🔒 Locked (>2h since delivery)"
                                    : `✏️ Editable (${deliveredWin.minutesRemaining}m left)`}
                                </span>
                              )}
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm mt-3">
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <p className="text-muted-foreground text-xs font-bold uppercase">Customer</p>
                                  <button
                                    type="button"
                                    onClick={() => setEditingOrder({ ...order })}
                                    className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                                  >
                                    <Edit2 className="w-3 h-3" /> Edit Details
                                  </button>
                                </div>
                                <p className="font-medium text-foreground">{order.customerName}</p>
                                <p className="text-muted-foreground text-xs break-all">{order.customerPhone} • {order.customerEmail}</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground text-xs font-bold uppercase mb-1">Delivery Info</p>
                                <p className="font-medium text-foreground">{order.address}, Sector {order.sector}</p>
                                {order.landmark && <p className="text-muted-foreground text-xs">Landmark: {order.landmark}</p>}
                                <p className="text-muted-foreground text-xs">{order.deliveryType} • {order.deliveryTime}</p>
                                {order.location?.mapsUrl && (
                                  <a
                                    href={order.location.mapsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 mt-1 text-xs font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-lg hover:bg-primary/20 transition-colors"
                                  >
                                    <MapPin className="w-3.5 h-3.5" />
                                    GPS Pin ({order.location.distanceKm ?? "?"} km) — Open Map
                                  </a>
                                )}
                              </div>
                            </div>

                            <div className="mt-4">
                              <p className="text-muted-foreground text-xs font-bold uppercase mb-1.5">Ordered Items &amp; Selections</p>
                              <div className="bg-white border border-border rounded-xl p-3.5 w-full max-w-xl shadow-xs divide-y divide-border/60">
                                {(() => {
                                  const itemsList = Array.isArray(order.items)
                                    ? order.items
                                    : typeof order.items === 'string'
                                      ? (() => { try { return JSON.parse(order.items); } catch { return []; } })()
                                      : [];

                                  if (itemsList.length === 0) {
                                    return <p className="text-xs text-muted-foreground italic py-1">No items details found</p>;
                                  }

                                  return itemsList.map((i: any, idx: number) => {
                                    const extrasList = Array.isArray(i.extras) ? i.extras : [];
                                    const sabjis = extrasList.filter((e: any) => e.price === 0);
                                    const addons = extrasList.filter((e: any) => e.price > 0);

                                    return (
                                      <div key={idx} className="py-2 first:pt-0 last:pb-0">
                                        <div className="flex justify-between items-start text-sm">
                                          <span className="font-bold text-foreground">
                                            <span className="text-primary font-black mr-1">{i.quantity}×</span> {i.title}
                                          </span>
                                          <span className="font-bold text-foreground shrink-0 ml-3">₹{(i.price || 0) * (i.quantity || 1)}</span>
                                        </div>

                                        {sabjis.length > 0 && (
                                          <div className="mt-1 flex flex-wrap gap-1">
                                            <span className="text-[11px] font-bold text-orange-800 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-md">
                                              🍛 Sabjis: {sabjis.map((s: any) => s.name).join(", ")}
                                            </span>
                                          </div>
                                        )}

                                        {addons.length > 0 && (
                                          <div className="mt-1 flex flex-wrap gap-1">
                                            {addons.map((a: any, aIdx: number) => (
                                              <span key={aIdx} className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                                + {a.name} (+₹{a.price})
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  });
                                })()}
                              </div>
                            </div>

                            {order.customFields && Object.keys(order.customFields).length > 0 && (
                              <div className="mt-3 p-3 bg-blue-50/70 border border-blue-200/80 rounded-xl text-xs space-y-1 w-full max-w-xl">
                                <p className="font-bold text-blue-900 uppercase tracking-wider">Custom Order Details</p>
                                {Object.entries(order.customFields).map(([key, val]) => (
                                  <p key={key} className="text-blue-950">
                                    <span className="font-semibold text-blue-800">{key}:</span> {String(val)}
                                  </p>
                                ))}
                              </div>
                            )}

                            {order.utr && (
                              <div className="mt-2 text-xs bg-purple-50 text-purple-900 p-2 rounded-lg border border-purple-200 inline-block font-mono">
                                <strong>UPI UTR / Ref:</strong> {order.utr}
                              </div>
                            )}

                            {order.notes && (
                              <div className="mt-3 text-sm bg-orange-50 text-orange-800 p-2.5 rounded-xl border border-orange-200 inline-block">
                                <strong>Notes / Instructions:</strong> {order.notes}
                              </div>
                            )}
                          </div>

                          <div className="md:w-64 flex flex-col md:items-end justify-between">
                            <div className="bg-gray-100 p-4 rounded-xl w-full text-sm">
                              <div className="flex justify-between mb-1"><span className="text-muted-foreground">Subtotal</span><span>₹{order.subtotal}</span></div>
                              <div className="flex justify-between mb-1"><span className="text-muted-foreground">Delivery</span><span>₹{order.deliveryCharge}</span></div>
                              {order.subscriptionDiscount > 0 && <div className="flex justify-between mb-1 text-green-600"><span className="text-muted-foreground">Sub. Discount</span><span>-₹{order.subscriptionDiscount}</span></div>}
                              {order.discount > 0 && <div className="flex justify-between mb-1 text-green-600"><span className="text-muted-foreground">Coupon</span><span>-₹{order.discount}</span></div>}
                              <div className="flex justify-between font-bold text-lg border-t border-gray-200 mt-2 pt-2 text-primary"><span>Total</span><span>₹{order.totalAmount}</span></div>
                              <div className="mt-2 text-xs text-center text-muted-foreground uppercase">{order.paymentMethod}</div>
                            </div>

                            <div className="w-full mt-4 space-y-2">
                              {order.status === 'pending' ? (
                                <button onClick={() => handleApproveOrder(order.id)} className="w-full bg-primary text-white font-bold py-3 rounded-xl shadow-lg hover:bg-primary/90 transition-all flex items-center justify-center gap-2">
                                  <CheckCircle className="w-5 h-5" /> APPROVE &amp; CONFIRM
                                </button>
                              ) : (
                                <div className="space-y-2">
                                  <label className="text-xs font-bold text-muted-foreground uppercase block">
                                    {isLockedDelivered ? "Locked (Delivered > 2h ago)" : "Update Status (Syncs Live)"}
                                  </label>
                                  <select
                                    disabled={isLockedDelivered}
                                    className="w-full border border-border rounded-xl p-3 text-sm font-bold bg-white disabled:opacity-50 disabled:cursor-not-allowed"
                                    value={order.status}
                                    onChange={(e) => handleStatusChange(order.id, e.target.value)}
                                  >
                                    <option value="confirmed">Order Confirmed (Sends Email)</option>
                                    <option value="preparing">Food is Preparing (Website Only)</option>
                                    <option value="out_for_delivery">Food is Out for Delivery (Website Only)</option>
                                    <option value="delivered">Delivered (Sends Email)</option>
                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                  <div className="grid grid-cols-3 gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isLockedDelivered}
                                      onClick={() => handleStatusChange(order.id, "preparing")}
                                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-40 ${
                                        order.status === "preparing" ? "bg-orange-600 text-white border-orange-600" : "bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100"
                                      }`}
                                    >
                                      Preparing
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isLockedDelivered}
                                      onClick={() => handleStatusChange(order.id, "out_for_delivery")}
                                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-40 ${
                                        order.status === "out_for_delivery" ? "bg-purple-600 text-white border-purple-600" : "bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100"
                                      }`}
                                    >
                                      Out Delivery
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isLockedDelivered}
                                      onClick={() => handleStatusChange(order.id, "delivered")}
                                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-40 ${
                                        order.status === "delivered" ? "bg-green-600 text-white border-green-600" : "bg-green-50 text-green-800 border-green-200 hover:bg-green-100"
                                      }`}
                                    >
                                      Delivered
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                        </div>
                      </div>
                      );
                    })}

                    {orderTotalPages > 1 && (
                      <div className="p-4 flex items-center justify-between bg-gray-50">
                        <span className="text-xs font-bold text-muted-foreground">
                          Page {safeOrderPage} of {orderTotalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={safeOrderPage <= 1}
                            onClick={() => setOrderPage(p => Math.max(1, p - 1))}
                            className="px-3 py-1.5 rounded-lg border border-border bg-white text-xs font-bold disabled:opacity-40"
                          >
                            Previous
                          </button>
                          <button
                            type="button"
                            disabled={safeOrderPage >= orderTotalPages}
                            onClick={() => setOrderPage(p => Math.min(orderTotalPages, p + 1))}
                            className="px-3 py-1.5 rounded-lg border border-border bg-white text-xs font-bold disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })()}

            {/* ── SUBSCRIPTION REQUESTS TAB ── */}
            {activeTab === "subrequests" && (
              <div className="bg-white rounded-2xl border border-border shadow-sm">
                <div className="p-6 border-b border-border flex justify-between items-center">
                  <div>
                    <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
                      🌟 Subscription Requests
                      {subRequests.filter(r => r.status === 'pending').length > 0 && (
                        <span className="bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full font-bold">
                          {subRequests.filter(r => r.status === 'pending').length} Pending
                        </span>
                      )}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1">Review customer subscription requests, verify payment/UTR, and activate their monthly plan.</p>
                  </div>
                  <button onClick={() => fetchSubRequests(creds.u, creds.p)} className="text-primary text-sm font-bold hover:underline">Refresh</button>
                </div>

                {loadingSubRequests ? (
                  <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
                ) : subRequests.length === 0 ? (
                  <p className="text-center text-muted-foreground py-20">No subscription requests yet.</p>
                ) : (
                  <div className="divide-y divide-border">
                    {subRequests.map(req => (
                      <div key={req.id} className={`p-6 hover:bg-gray-50 transition-colors ${req.status === 'pending' ? 'bg-amber-50/30' : ''}`}>
                        <div className="flex flex-col md:flex-row justify-between gap-6">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              <span className="font-heading font-bold text-lg text-foreground">{req.name}</span>
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                                req.status === 'pending' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                                req.status === 'approved' ? 'bg-green-100 text-green-800 border border-green-300' :
                                'bg-red-100 text-red-800 border border-red-300'
                              }`}>
                                {req.status}
                              </span>
                            </div>
                            
                            <p className="text-sm text-muted-foreground">{req.email} • {req.phone}</p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 text-xs">
                              <div className="bg-white border border-border rounded-xl p-3 space-y-1">
                                <p className="font-bold text-primary uppercase text-[10px] tracking-wider">Plan Details</p>
                                <p className="font-bold text-foreground text-sm">{req.planName} — ₹{req.planPrice}</p>
                                <p className="text-muted-foreground">Requested on {new Date(req.createdAt).toLocaleDateString('en-IN')}</p>
                              </div>

                              <div className="bg-white border border-border rounded-xl p-3 space-y-1">
                                <p className="font-bold text-primary uppercase text-[10px] tracking-wider">Delivery Details</p>
                                <p className="font-medium text-foreground">{req.address || "No address entered"}, Sector {req.sector}</p>
                                {req.landmark && <p className="text-muted-foreground">Landmark: {req.landmark}</p>}
                                <p className="text-muted-foreground">{req.deliveryType || "Office Gate"} • {req.deliveryTime || "Lunch"}</p>
                              </div>
                            </div>

                            {/* UTR / Transaction ID */}
                            {req.utr && (
                              <div className="mt-3 text-xs bg-purple-50 text-purple-900 p-2.5 rounded-xl border border-purple-200 inline-flex items-center gap-2">
                                <span className="font-bold">UPI UTR Ref:</span>
                                <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-purple-300">{req.utr}</span>
                              </div>
                            )}

                            {req.notes && (
                              <div className="mt-2 text-xs bg-amber-50 text-amber-900 p-2 rounded-lg border border-amber-200 block max-w-xl">
                                <strong>Customer Notes:</strong> {req.notes}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col justify-center items-end gap-2 shrink-0">
                            {req.status === 'pending' ? (
                              <div className="space-y-2 w-full md:w-44">
                                <button
                                  onClick={() => handleApproveSubRequest(req.id)}
                                  className="w-full bg-primary text-white font-bold py-2.5 px-4 rounded-xl hover:bg-primary/90 shadow-md text-sm flex items-center justify-center gap-1.5"
                                >
                                  <CheckCircle className="w-4 h-4" /> Approve & Activate
                                </button>
                                <button
                                  onClick={() => handleRejectSubRequest(req.id)}
                                  className="w-full bg-gray-100 text-red-600 font-bold py-2 px-4 rounded-xl hover:bg-red-50 text-sm"
                                >
                                  Reject Request
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {req.status === 'approved' ? `Approved on ${new Date(req.approvedAt || req.createdAt).toLocaleDateString()}` : 'Rejected'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── USERS TAB ── */}
            {activeTab === "users" && (() => {
              const userMonths = Array.from(
                new Set(users.map(u => (u.createdAt ? String(u.createdAt).slice(0, 7) : "")).filter(Boolean))
              ).sort((a, b) => b.localeCompare(a));

              const weekStartStr = addDaysToIstDate(todayIstStr, -6);

              const filteredUsers = users.filter(u => {
                const createdIst = u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "";
                if (userPeriodFilter === "daily" && createdIst !== todayIstStr) return false;
                if (userPeriodFilter === "weekly" && (createdIst < weekStartStr || createdIst > todayIstStr)) return false;
                if (userPeriodFilter === "monthly") {
                  const targetMonth = userMonthFilter === "all" ? todayIstStr.slice(0, 7) : userMonthFilter;
                  if (userMonthFilter !== "all" && !createdIst.startsWith(targetMonth)) return false;
                }
                if (userMonthFilter !== "all" && userPeriodFilter === "all" && !(u.createdAt || "").startsWith(userMonthFilter)) return false;
                if (userSearch.trim()) {
                  const q = userSearch.toLowerCase();
                  if (
                    !(u.name || "").toLowerCase().includes(q) &&
                    !(u.email || "").toLowerCase().includes(q) &&
                    !(u.phone || "").includes(q) &&
                    !(u.address || "").toLowerCase().includes(q)
                  ) return false;
                }
                return true;
              });

              const USER_PAGE_SIZE = 15;
              const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / USER_PAGE_SIZE));
              const safeUserPage = Math.min(userPage, totalUserPages);
              const pagedUsers = filteredUsers.slice((safeUserPage - 1) * USER_PAGE_SIZE, safeUserPage * USER_PAGE_SIZE);

              return (
                <div className="bg-white rounded-2xl border border-border p-5 sm:p-6 shadow-sm space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-heading font-bold text-foreground">
                        👥 Customers ({filteredUsers.length} / {users.length})
                      </h2>
                      <p className="text-xs text-muted-foreground font-subheading">
                        Filter Daily / Weekly / Monthly &amp; edit customer email, phone, or saved delivery address anytime
                      </p>
                    </div>
                    <button onClick={() => fetchUsers(creds.u, creds.p)} className="text-primary text-sm font-bold hover:underline self-start sm:self-auto flex items-center gap-1">
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>

                  {/* Period + Search Controls */}
                  <div className="bg-gray-50 p-3 rounded-xl border border-border space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase text-muted-foreground mr-1">Filter:</span>
                      {(["daily", "weekly", "monthly", "all"] as const).map((period) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() => { setUserPeriodFilter(period); setUserPage(1); }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                            userPeriodFilter === period
                              ? "bg-primary text-white shadow-xs"
                              : "bg-white border border-border text-foreground hover:bg-gray-100"
                          }`}
                        >
                          {period === "all" ? "All Time" : period}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <input
                          type="text"
                          placeholder="Search customer name, email, phone, address..."
                          value={userSearch}
                          onChange={e => { setUserSearch(e.target.value); setUserPage(1); }}
                          className="w-full pl-9 pr-3 py-2 bg-white border border-border rounded-lg text-xs"
                        />
                      </div>
                      <select
                        value={userMonthFilter}
                        onChange={e => { setUserMonthFilter(e.target.value); setUserPage(1); }}
                        className="border border-border bg-white rounded-lg px-3 py-2 text-xs font-bold"
                      >
                        <option value="all">All Months ({users.length})</option>
                        {userMonths.map(m => (
                          <option key={m} value={m}>
                            {new Date(`${m}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {loadingUsers ? (
                    <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
                  ) : (
                    <div className="space-y-2.5">
                      {pagedUsers.length === 0 ? <p className="text-center text-muted-foreground py-10 text-sm">No customers found for this filter.</p> : null}
                      {pagedUsers.map(u => (
                        <div key={u.id} className="border border-border rounded-xl p-3.5 flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-gray-50">
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-bold text-sm text-foreground">{u.name}</p>
                            <p className="text-xs text-muted-foreground break-all">{u.email} {u.phone ? `• ${u.phone}` : ''}</p>
                            {u.address && (
                              <p className="text-[11px] text-foreground/75 flex items-center gap-1 pt-0.5">
                                <MapPin className="w-3 h-3 text-primary shrink-0" />
                                <span>{u.address}{u.sector ? `, Sector ${u.sector}` : ''}</span>
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <div className="text-xs text-muted-foreground sm:text-right">
                              <p>Joined {new Date(u.createdAt).toLocaleDateString("en-IN")}</p>
                              <p>{u.hasPlacedOrder ? "Has Ordered" : "No Orders Yet"}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingUser({ ...u })}
                              className="px-3 py-1.5 rounded-lg bg-white border border-border text-xs font-bold text-primary hover:bg-primary hover:text-white transition-colors flex items-center gap-1"
                            >
                              <Edit2 className="w-3.5 h-3.5" /> Edit
                            </button>
                          </div>
                        </div>
                      ))}

                      {totalUserPages > 1 && (
                        <div className="flex items-center justify-between pt-3 border-t border-border">
                          <span className="text-xs text-muted-foreground font-bold">Page {safeUserPage} of {totalUserPages}</span>
                          <div className="flex gap-2">
                            <button type="button" disabled={safeUserPage <= 1} onClick={() => setUserPage(p => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-border text-xs font-bold disabled:opacity-40">Previous</button>
                            <button type="button" disabled={safeUserPage >= totalUserPages} onClick={() => setUserPage(p => Math.min(totalUserPages, p + 1))} className="px-3 py-1.5 rounded-lg border border-border text-xs font-bold disabled:opacity-40">Next</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ── CUSTOMER SUBSCRIPTIONS TAB ── */}
            {activeTab === "customersubs" && (() => {
              // Build sorted list of all available YYYY-MM months across subscriptions + current month
              const monthSet = new Set<string>([todayIstStr.slice(0, 7)]);
              customerSubs.forEach((s: any) => {
                if (s.startDate) monthSet.add(String(s.startDate).slice(0, 7));
                if (s.endDate) monthSet.add(String(s.endDate).slice(0, 7));
              });
              const availableMonths = Array.from(monthSet).filter(Boolean).sort((a, b) => b.localeCompare(a));

              const subWeekStart = addDaysToIstDate(trackingDate, -6);

              const filteredSubs = customerSubs.filter((sub: any) => {
                if (subPeriodMode === "daily") {
                  if (sub.startDate > trackingDate || sub.endDate < trackingDate) return false;
                } else if (subPeriodMode === "weekly") {
                  if (sub.startDate > trackingDate || sub.endDate < subWeekStart) return false;
                } else if (subPeriodMode === "monthly" && subMonthFilter !== "all") {
                  const sMonth = (sub.startDate || "").slice(0, 7);
                  const eMonth = (sub.endDate || sub.startDate || "").slice(0, 7);
                  if (subMonthMode === "started_in") {
                    if (sMonth !== subMonthFilter) return false;
                  } else {
                    if (!(sMonth <= subMonthFilter && eMonth >= subMonthFilter)) return false;
                  }
                }
                if (subStatusFilter !== "all" && sub.status !== subStatusFilter) return false;
                if (subPlanFilter !== "all") {
                  const bp = sub.basePlan || sub.mealType || "";
                  if (subPlanFilter === "basic" && bp !== "basic") return false;
                  if (subPlanFilter === "lunch" && bp !== "lunch") return false;
                  if (subPlanFilter === "dinner" && bp !== "dinner") return false;
                  if (subPlanFilter === "lunch_and_dinner" && bp !== "lunch_and_dinner" && bp !== "complete" && bp !== "both") return false;
                  if (subPlanFilter === "full" && bp !== "full") return false;
                }
                if (subSearch.trim()) {
                  const q = subSearch.toLowerCase();
                  const hay = `${sub.customerName || ""} ${sub.customerPhone || ""} ${sub.customerEmail || ""} ${sub.sector || ""} ${sub.address || ""} ${sub.planName || ""}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

              const PAGE_SIZE = 15;
              const totalPages = Math.max(1, Math.ceil(filteredSubs.length / PAGE_SIZE));
              const safePage = Math.min(subPage, totalPages);
              const pagedSubs = filteredSubs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

              const activeInFilter = filteredSubs.filter((s: any) => s.status === "active").length;
              const lunchDeliveredOnDate = filteredSubs.reduce((sum: number, s: any) => sum + (s.dailyDeliveryMap?.[trackingDate]?.lunch ?? 0), 0);
              const dinnerDeliveredOnDate = filteredSubs.reduce((sum: number, s: any) => sum + (s.dailyDeliveryMap?.[trackingDate]?.dinner ?? 0), 0);

              return (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
                      💳 Customer Meal Subscriptions
                      <span className="text-xs bg-primary/10 text-primary font-bold px-2.5 py-0.5 rounded-full">
                        {filteredSubs.length} Shown / {customerSubs.length} Total
                      </span>
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5 font-subheading">
                      Monthly customer view, independent Lunch/Dinner delivery ticks, meal shifting &amp; multi-meal day counts
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setShowOfflineModal(true)}
                      className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-xl text-sm font-subheading font-bold hover:bg-primary/90 shadow-sm transition-colors"
                    >
                      <UserPlus className="w-4 h-4" /> Add Offline Subscriber
                    </button>
                    <button onClick={() => fetchCustomerSubs(creds.u, creds.p)} className="text-primary text-sm font-bold hover:underline">
                      Refresh
                    </button>
                  </div>
                </div>

                {/* Monthly Summary KPI Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-gray-50 border border-border rounded-xl p-3">
                    <p className="text-[11px] text-muted-foreground font-bold uppercase">In Selected View</p>
                    <p className="text-xl font-heading font-black text-foreground mt-0.5">{filteredSubs.length}</p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    <p className="text-[11px] text-emerald-700 font-bold uppercase">Active Plans</p>
                    <p className="text-xl font-heading font-black text-emerald-800 mt-0.5">{activeInFilter}</p>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <p className="text-[11px] text-amber-800 font-bold uppercase">🍱 Lunch ({trackingDate})</p>
                    <p className="text-xl font-heading font-black text-amber-900 mt-0.5">{lunchDeliveredOnDate} Delivered</p>
                  </div>
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                    <p className="text-[11px] text-indigo-800 font-bold uppercase">🍽️ Dinner ({trackingDate})</p>
                    <p className="text-xl font-heading font-black text-indigo-900 mt-0.5">{dinnerDeliveredOnDate} Delivered</p>
                  </div>
                </div>

                {/* Month Tabs + Daily/Weekly/Monthly Filter + Delivery Tracking Date */}
                <div className="bg-gray-50 border border-border rounded-2xl p-4 space-y-3">
                  {/* Period Quick Switcher: Daily / Weekly / Monthly / All */}
                  <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border/70">
                    <span className="text-[11px] font-bold uppercase text-muted-foreground mr-1">Filter Period:</span>
                    {(["daily", "weekly", "monthly", "all"] as const).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => { setSubPeriodMode(period); setSubPage(1); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                          subPeriodMode === period
                            ? "bg-foreground text-white shadow-xs"
                            : "bg-white border border-border text-foreground hover:bg-gray-100"
                        }`}
                      >
                        {period === "all" ? "All Time" : period}
                      </button>
                    ))}
                  </div>

                  {/* Monthly Quick Pills */}
                  {subPeriodMode === "monthly" && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <span className="text-[11px] font-bold uppercase text-muted-foreground shrink-0 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-primary" /> Month:
                    </span>
                    <button
                      type="button"
                      onClick={() => { setSubMonthFilter("all"); setSubPage(1); }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                        subMonthFilter === "all" ? "bg-primary text-white shadow-xs" : "bg-white border border-border text-foreground hover:bg-gray-100"
                      }`}
                    >
                      All Months
                    </button>
                    {availableMonths.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => { setSubMonthFilter(m); setSubPage(1); }}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                          subMonthFilter === m ? "bg-primary text-white shadow-xs" : "bg-white border border-border text-foreground hover:bg-gray-100"
                        }`}
                      >
                        {new Date(`${m}-01`).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}
                      </button>
                    ))}
                  </div>
                  )}

                  {/* Filter Controls Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                    <div className="relative lg:col-span-2">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        placeholder="Search name, phone, sector, plan..."
                        value={subSearch}
                        onChange={(e) => { setSubSearch(e.target.value); setSubPage(1); }}
                        className="w-full pl-9 pr-3 py-2 bg-white border border-border rounded-xl text-xs"
                      />
                    </div>

                    <select
                      value={subMonthMode}
                      onChange={(e) => { setSubMonthMode(e.target.value as any); setSubPage(1); }}
                      className="bg-white border border-border rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <option value="active_in">Active During Month</option>
                      <option value="started_in">Started In Month</option>
                    </select>

                    <select
                      value={subStatusFilter}
                      onChange={(e) => { setSubStatusFilter(e.target.value); setSubPage(1); }}
                      className="bg-white border border-border rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <option value="all">All Statuses</option>
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                      <option value="expired">Expired</option>
                      <option value="cancelled">Cancelled</option>
                    </select>

                    <select
                      value={subPlanFilter}
                      onChange={(e) => { setSubPlanFilter(e.target.value); setSubPage(1); }}
                      className="bg-white border border-border rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <option value="all">All Plans</option>
                      <option value="basic">Basic Plan (12 Meals)</option>
                      <option value="lunch">Lunch Plan</option>
                      <option value="dinner">Dinner Plan</option>
                      <option value="lunch_and_dinner">Lunch &amp; Dinner</option>
                      <option value="full">Complete Plan</option>
                    </select>

                    <div className="flex items-center gap-2 bg-white border border-primary/30 rounded-xl px-2.5 py-1.5">
                      <span className="text-[10px] font-bold text-primary uppercase whitespace-nowrap">Tick Date:</span>
                      <input
                        type="date"
                        value={trackingDate}
                        onChange={(e) => setTrackingDate(e.target.value)}
                        className="w-full text-xs font-bold focus:outline-none bg-transparent"
                      />
                    </div>
                  </div>
                </div>

                {loadingSubs ? (
                  <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
                ) : (
                  <div className="space-y-4">
                    {pagedSubs.length === 0 ? <p className="text-center text-muted-foreground py-10">No subscriptions found for this month / filter.</p> : null}
                    {pagedSubs.map(sub => {
                      const isExpanded = expandedSubId === sub.id;
                      const subLogs = deliveryLogsBySub[sub.id] || [];
                      const isLoadingLogs = loadingLogsSubId === sub.id;
                      const daySlots = sub.dailyDeliveryMap?.[trackingDate] || {};
                      const lunchCount = daySlots.lunch ?? 0;
                      const dinnerCount = daySlots.dinner ?? 0;
                      const breakfastCount = daySlots.breakfast ?? 0;
                      const isLunchOnlyPlan = sub.basePlan === "lunch" || sub.mealType === "lunch";
                      const isDinnerOnlyPlan = sub.basePlan === "dinner" || sub.mealType === "dinner";
                      const totalMeals = sub.totalMeals || 0;
                      const usedMeals = sub.usedMeals || 0;
                      const remainingMeals = totalMeals ? Math.max(0, totalMeals - usedMeals) : null;
                      const trackMonthKey = trackingDate.slice(0, 7);
                      const monthSpecialEdits = sub.monthlySpecialEdits?.[trackMonthKey] ?? 0;

                      const slotTimestamps = sub.dailyDeliveryTimestamps?.[trackingDate] || {};
                      const lunchLocked = lunchCount > 0 && slotTimestamps.lunch && !isWithinDeliveredEditWindow(slotTimestamps.lunch).editable;
                      const dinnerLocked = dinnerCount > 0 && slotTimestamps.dinner && !isWithinDeliveredEditWindow(slotTimestamps.dinner).editable;
                      const breakfastLocked = breakfastCount > 0 && slotTimestamps.breakfast && !isWithinDeliveredEditWindow(slotTimestamps.breakfast).editable;
                      const isExpiredSub = sub.status !== 'active' || (sub.endDate && todayIstStr > sub.endDate);

                      return (
                        <div key={sub.id} className="border border-border rounded-2xl p-5 bg-gray-50 hover:bg-gray-50/80 transition-all space-y-4">
                          <div className="flex flex-col lg:flex-row justify-between items-start gap-4">
                            <div className="space-y-1.5 flex-1">
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <span className="font-heading font-bold text-base text-foreground">
                                  {sub.customerName || sub.planName}
                                </span>
                                <span className="font-bold text-xs bg-primary/10 text-primary px-2.5 py-0.5 rounded-full">
                                  {sub.planName}
                                </span>
                                {sub.validityDays && (
                                  <span className="text-[10px] font-bold bg-gray-200 text-gray-800 px-2 py-0.5 rounded">
                                    {sub.validityDays}d Validity
                                  </span>
                                )}
                                {sub.isOffline ? (
                                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded border border-amber-200 uppercase">
                                    Offline / Cash
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded border border-blue-200 uppercase">
                                    Online
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                                  !isExpiredSub ? 'bg-green-100 text-green-800 border border-green-200' : 'bg-red-100 text-red-700 border border-red-200'
                                }`}>
                                  {todayIstStr > (sub.endDate || '9999') && sub.status === 'active' ? 'expired' : sub.status}
                                </span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                  monthSpecialEdits >= MAX_MONTHLY_SPECIAL_MEAL_EDITS
                                    ? "bg-red-50 text-red-700 border-red-200"
                                    : "bg-purple-50 text-purple-800 border-purple-200"
                                }`}>
                                  Shifts/Extra ({trackMonthKey}): {monthSpecialEdits}/{MAX_MONTHLY_SPECIAL_MEAL_EDITS}
                                </span>
                              </div>

                              <p className="text-xs text-muted-foreground">
                                {sub.customerPhone ? <strong>{sub.customerPhone}</strong> : `User ID: ${sub.userId}`}
                                {sub.customerEmail ? ` • ${sub.customerEmail}` : ''}
                              </p>
                              
                              {sub.separateAddresses ? (
                                <div className="mt-1 space-y-0.5">
                                  {sub.breakfastDelivery?.address && (
                                    <p className="text-xs text-foreground/80 flex items-center gap-1">
                                      <span className="text-orange-600">🥐</span>
                                      <span><strong>Breakfast:</strong> {sub.breakfastDelivery.address}, Sector {sub.breakfastDelivery.sector} – {sub.breakfastDelivery.deliveryType}</span>
                                    </p>
                                  )}
                                  {sub.lunchDelivery?.address && (
                                    <p className="text-xs text-foreground/80 flex items-center gap-1">
                                      <span className="text-amber-600">🍱</span>
                                      <span><strong>Lunch:</strong> {sub.lunchDelivery.address}, Sector {sub.lunchDelivery.sector} – {sub.lunchDelivery.deliveryType}</span>
                                    </p>
                                  )}
                                  {sub.dinnerDelivery?.address && (
                                    <p className="text-xs text-foreground/80 flex items-center gap-1">
                                      <span className="text-indigo-600">🍽️</span>
                                      <span><strong>Dinner:</strong> {sub.dinnerDelivery.address}, Sector {sub.dinnerDelivery.sector} – {sub.dinnerDelivery.deliveryType}</span>
                                    </p>
                                  )}
                                </div>
                              ) : sub.address && (
                                <p className="text-xs text-foreground/80 flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-primary shrink-0" />
                                  <span>{sub.address}, Sector {sub.sector} {sub.deliveryTime ? `(${sub.deliveryTime})` : ''}</span>
                                </p>
                              )}

                              <p className="text-[11px] text-muted-foreground">
                                <strong>Validity:</strong> {new Date(sub.startDate).toLocaleDateString("en-IN")} – {new Date(sub.endDate).toLocaleDateString("en-IN")}
                                {totalMeals > 0 ? ` • Used: ${usedMeals}/${totalMeals} • Remaining: ${remainingMeals}` : ''}
                                {` (🍱 Lunch: ${sub.lunchUsedMeals || 0} | 🍽️ Dinner: ${sub.dinnerUsedMeals || 0})`}
                              </p>

                              {/* Separate Lunch & Dinner Daily Delivery Ticks + Multi-Meal Count Steppers + 2h Edit Lock */}
                              {!isExpiredSub && (
                                <div className="pt-2 space-y-2">
                                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                                    Daily Meal Tick &amp; Count for {trackingDate} (2h Edit Window • Max {MAX_MONTHLY_SPECIAL_MEAL_EDITS} Shifts/Extra per Month):
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    {/* BREAKFAST CONTROL (If included) */}
                                    {(sub.basePlan === 'full' || sub.hasBreakfastAddon) && (
                                      <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold ${
                                        breakfastCount > 0 ? "bg-orange-100 border-orange-400 text-orange-950" : "bg-white border-border text-foreground"
                                      }`}>
                                        <button
                                          type="button"
                                          disabled={Boolean(breakfastLocked) || updatingSlotKey === `${sub.id}:breakfast`}
                                          onClick={() => handleSetMealSlotCount(sub, "breakfast", breakfastCount > 0 ? 0 : 1)}
                                          className="flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                        >
                                          <span className={`w-4 h-4 rounded border flex items-center justify-center ${breakfastCount > 0 ? "bg-orange-600 border-orange-600 text-white" : "border-gray-300 bg-white"}`}>
                                            {breakfastCount > 0 && <Check className="w-3 h-3 stroke-[3]" />}
                                          </span>
                                          <span>🥐 B&apos;fast {breakfastLocked ? "🔒" : ""}</span>
                                        </button>
                                        <div className="flex items-center gap-1 ml-1 pl-1.5 border-l border-black/10">
                                          <button
                                            type="button"
                                            disabled={Boolean(breakfastLocked) || breakfastCount <= 0 || updatingSlotKey === `${sub.id}:breakfast`}
                                            onClick={() => handleSetMealSlotCount(sub, "breakfast", breakfastCount - 1)}
                                            className="w-5 h-5 rounded bg-white border border-border flex items-center justify-center hover:bg-gray-100 disabled:opacity-40"
                                          >-</button>
                                          <span className="w-4 text-center">{breakfastCount}</span>
                                          <button
                                            type="button"
                                            disabled={Boolean(breakfastLocked) || updatingSlotKey === `${sub.id}:breakfast`}
                                            onClick={() => handleSetMealSlotCount(sub, "breakfast", breakfastCount + 1)}
                                            className="w-5 h-5 rounded bg-white border border-border flex items-center justify-center hover:bg-gray-100 disabled:opacity-40"
                                          >+</button>
                                        </div>
                                      </div>
                                    )}

                                    {/* LUNCH CONTROL */}
                                    <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold ${
                                      lunchCount > 0 ? "bg-amber-100 border-amber-400 text-amber-950" : "bg-white border-border text-foreground"
                                    }`}>
                                      <button
                                        type="button"
                                        disabled={Boolean(lunchLocked) || updatingSlotKey === `${sub.id}:lunch`}
                                        onClick={() => handleSetMealSlotCount(sub, "lunch", lunchCount > 0 ? 0 : 1)}
                                        className="flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                        title={lunchLocked ? "Locked (>2h since marked delivered)" : isDinnerOnlyPlan ? "Mark Lunch Delivered (Shifted)" : "Toggle Lunch Delivered"}
                                      >
                                        <span className={`w-4 h-4 rounded border flex items-center justify-center ${lunchCount > 0 ? "bg-amber-600 border-amber-600 text-white" : "border-gray-300 bg-white"}`}>
                                          {lunchCount > 0 && <Check className="w-3 h-3 stroke-[3]" />}
                                        </span>
                                        <span>🍱 Lunch {lunchLocked ? "🔒" : ""}</span>
                                        {isDinnerOnlyPlan && (
                                          <span className="text-[9px] bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded uppercase">Shift</span>
                                        )}
                                      </button>
                                      <div className="flex items-center gap-1 ml-1 pl-1.5 border-l border-black/10">
                                        <button
                                          type="button"
                                          disabled={Boolean(lunchLocked) || lunchCount <= 0 || updatingSlotKey === `${sub.id}:lunch`}
                                          onClick={() => handleSetMealSlotCount(sub, "lunch", lunchCount - 1)}
                                          className="w-5 h-5 rounded bg-white border border-border flex items-center justify-center hover:bg-gray-100 disabled:opacity-40"
                                        >-</button>
                                        <span className="w-4 text-center">{lunchCount}</span>
                                        <button
                                          type="button"
                                          disabled={Boolean(lunchLocked) || updatingSlotKey === `${sub.id}:lunch`}
                                          onClick={() => handleSetMealSlotCount(sub, "lunch", lunchCount + 1)}
                                          className="w-5 h-5 rounded bg-white border border-border flex items-center justify-center hover:bg-gray-100 disabled:opacity-40"
                                        >+</button>
                                      </div>
                                    </div>

                                    {/* DINNER CONTROL */}
                                    <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold ${
                                      dinnerCount > 0 ? "bg-indigo-100 border-indigo-400 text-indigo-950" : "bg-white border-border text-foreground"
                                    }`}>
                                      <button
                                        type="button"
                                        disabled={Boolean(dinnerLocked) || updatingSlotKey === `${sub.id}:dinner`}
                                        onClick={() => handleSetMealSlotCount(sub, "dinner", dinnerCount > 0 ? 0 : 1)}
                                        className="flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                        title={dinnerLocked ? "Locked (>2h since marked delivered)" : isLunchOnlyPlan ? "Mark Dinner Delivered (Shifted)" : "Toggle Dinner Delivered"}
                                      >
                                        <span className={`w-4 h-4 rounded border flex items-center justify-center ${dinnerCount > 0 ? "bg-indigo-600 border-indigo-600 text-white" : "border-gray-300 bg-white"}`}>
                                          {dinnerCount > 0 && <Check className="w-3 h-3 stroke-[3]" />}
                                        </span>
                                        <span>🍽️ Dinner {dinnerLocked ? "🔒" : ""}</span>
                                        {isLunchOnlyPlan && (
                                          <span className="text-[9px] bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded uppercase">Shift</span>
                                        )}
                                      </button>
                                      <div className="flex items-center gap-1 ml-1 pl-1.5 border-l border-black/10">
                                        <button
                                          type="button"
                                          disabled={Boolean(dinnerLocked) || dinnerCount <= 0 || updatingSlotKey === `${sub.id}:dinner`}
                                          onClick={() => handleSetMealSlotCount(sub, "dinner", dinnerCount - 1)}
                                          className="w-5 h-5 rounded bg-white border border-border flex items-center justify-center hover:bg-gray-100 disabled:opacity-40"
                                        >-</button>
                                        <span className="w-4 text-center">{dinnerCount}</span>
                                        <button
                                          type="button"
                                          disabled={Boolean(dinnerLocked) || updatingSlotKey === `${sub.id}:dinner`}
                                          onClick={() => handleSetMealSlotCount(sub, "dinner", dinnerCount + 1)}
                                          className="w-5 h-5 rounded bg-white border border-border flex items-center justify-center hover:bg-gray-100 disabled:opacity-40"
                                        >+</button>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingSub({ ...sub })}
                                className="flex-1 lg:flex-initial bg-white border border-primary/40 hover:bg-primary/5 text-primary text-xs font-bold px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <Edit2 className="w-3.5 h-3.5" /> Edit Details
                              </button>

                              <button
                                onClick={() => {
                                  setActiveSubForDelivery(sub);
                                  setDeliveryForm({
                                    date: trackingDate,
                                    mealType: "all",
                                    status: "delivered",
                                    quantity: 1,
                                    notes: "",
                                    notifyCustomer: Boolean(sub.customerEmail)
                                  });
                                  setShowDeliveryModal(true);
                                }}
                                className="flex-1 lg:flex-initial bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <Utensils className="w-3.5 h-3.5" /> Log Custom
                              </button>

                              <button
                                onClick={() => toggleSubDeliveryLogs(sub.id)}
                                className="flex-1 lg:flex-initial bg-white border border-border hover:bg-gray-100 text-foreground text-xs font-bold px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <History className="w-3.5 h-3.5 text-muted-foreground" />
                                <span>{isExpanded ? "Hide Logs" : "View Logs"}</span>
                              </button>
                            </div>
                          </div>

                          {/* Expanded Delivery Log History for this Subscriber */}
                          {isExpanded && (
                            <div className="mt-4 pt-4 border-t border-border/80 bg-white rounded-xl p-4 space-y-3">
                              <div className="flex items-center justify-between">
                                <h4 className="font-heading font-bold text-xs uppercase tracking-wider text-foreground">
                                  Daily Delivery Log ({subLogs.length} entries)
                                </h4>
                                <button
                                  onClick={() => fetchSubDeliveryLogs(sub.id)}
                                  className="text-[11px] text-primary font-bold hover:underline flex items-center gap-1"
                                >
                                  <RefreshCw className={`w-3 h-3 ${isLoadingLogs ? "animate-spin" : ""}`} /> Refresh
                                </button>
                              </div>

                              {isLoadingLogs ? (
                                <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
                              ) : subLogs.length === 0 ? (
                                <p className="text-xs text-muted-foreground italic py-2">No daily delivery entries recorded yet.</p>
                              ) : (
                                <div className="divide-y divide-border/60 max-h-56 overflow-y-auto">
                                  {subLogs.map((log: any) => (
                                    <div key={log.id} className="py-2 flex items-center justify-between text-xs">
                                      <div>
                                        <span className="font-bold text-foreground">
                                          {new Date(log.date).toLocaleDateString("en-IN", { weekday: 'short', day: 'numeric', month: 'short' })}
                                        </span>
                                        {log.mealType && (
                                          <span className="ml-2 font-bold uppercase text-[10px] bg-gray-100 px-1.5 py-0.5 rounded">
                                            {log.mealType}{log.quantity && log.quantity > 1 ? ` ×${log.quantity}` : ''}
                                          </span>
                                        )}
                                        {log.notes && <span className="text-muted-foreground ml-2">({log.notes})</span>}
                                      </div>
                                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                        log.status === 'delivered' ? 'bg-green-100 text-green-800' :
                                        log.status === 'skipped' ? 'bg-amber-100 text-amber-800' :
                                        'bg-red-100 text-red-800'
                                      }`}>
                                        {log.status}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between pt-3 border-t border-border">
                        <span className="text-xs text-muted-foreground font-bold">
                          Page {safePage} of {totalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setSubPage(p => Math.max(1, p - 1))}
                            className="px-3 py-1.5 rounded-lg border border-border text-xs font-bold disabled:opacity-40 hover:bg-gray-100"
                          >
                            Previous
                          </button>
                          <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setSubPage(p => Math.min(totalPages, p + 1))}
                            className="px-3 py-1.5 rounded-lg border border-border text-xs font-bold disabled:opacity-40 hover:bg-gray-100"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })()}

            {/* ── COUPONS TAB ── */}
            {activeTab === "coupons" && (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-heading font-bold text-foreground">🎟️ Coupons</h2>
                  <button onClick={() => {
                    const newCoupon = { id: `coupon-${Date.now()}`, code: "NEW10", type: "fixed", discountAmount: 10, minOrderValue: 100, isActive: true, usageCount: 0 };
                    setData((d: SiteData) => ({ ...d, coupons: [...(d.coupons || []), newCoupon] }));
                  }} className="flex items-center gap-2 bg-primary/10 text-primary px-4 py-2 rounded-lg text-sm font-subheading font-bold hover:bg-primary/20 transition-colors">
                    <Plus className="w-4 h-4" /> Add Coupon
                  </button>
                </div>
                <div className="space-y-4">
                  {(data.coupons || []).map((coupon: any, idx: number) => (
                    <div key={coupon.id} className="border border-border rounded-xl p-4 bg-gray-50">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                        <Field label="Code" value={coupon.code} onChange={v => updateArr("coupons", idx, "code", v, setData)} />
                        <div>
                          <label className="block text-xs font-subheading font-medium text-foreground mb-1">Type</label>
                          <select
                            className="w-full border border-border rounded-lg px-3 py-2 text-sm font-subheading focus:outline-none"
                            value={coupon.type}
                            onChange={e => updateArr("coupons", idx, "type", e.target.value, setData)}
                          >
                            <option value="fixed">Fixed Amount (₹)</option>
                            <option value="percentage">Percentage (%)</option>
                          </select>
                        </div>
                        <Field label="Discount" value={String(coupon.discountAmount)} type="number" onChange={v => updateArr("coupons", idx, "discountAmount", Number(v), setData)} />
                        <Field label="Min Order Value (₹)" value={String(coupon.minOrderValue)} type="number" onChange={v => updateArr("coupons", idx, "minOrderValue", Number(v), setData)} />
                      </div>
                      <div className="flex items-center gap-4 justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-subheading">Active</span>
                          <button type='button' onClick={() => updateArr("coupons", idx, "isActive", !coupon.isActive, setData)}>
                            {coupon.isActive ? <ToggleRight className="w-7 h-7 text-primary" /> : <ToggleLeft className="w-7 h-7 text-muted-foreground" />}
                          </button>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-xs text-muted-foreground font-subheading">Uses: {coupon.usageCount || 0}</span>
                          <button
                            onClick={() => setData((d: SiteData) => ({ ...d, coupons: d.coupons.filter((_: any, i: number) => i !== idx) }))}
                            className="flex items-center gap-1 text-red-500 text-xs font-subheading hover:underline"
                          >
                            <Trash2 className="w-3 h-3" /> Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── MENU TAB ── */}
            {activeTab === "menu" && (
              <div className="space-y-8">
                {/* Push Daily Menu Email to Customers + Thali Selections */}
                <div className="bg-white rounded-2xl border border-primary/20 p-6 shadow-sm space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-heading font-bold text-foreground flex items-center gap-2">
                        📧 Push Daily Menu Email to Customers
                      </h2>
                      <p className="text-xs text-muted-foreground font-subheading mt-0.5">
                        Send Today&apos;s Lunch or Dinner menu by email with a button for customers to choose their Thali items. (Save Changes first if you edited the menu below!)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        value={menuEmailAudience}
                        onChange={(e) => setMenuEmailAudience(e.target.value as any)}
                        className="border border-border rounded-xl px-3 py-2 text-xs font-bold bg-gray-50"
                      >
                        <option value="subscribers">Active Subscribers Only</option>
                        <option value="all">All Registered Customers</option>
                      </select>
                      <button
                        type="button"
                        disabled={sendingMenuEmail !== null}
                        onClick={() => handlePushDailyMenuEmail("lunch")}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                      >
                        {sendingMenuEmail === "lunch" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        Push Lunch Menu Email
                      </button>
                      <button
                        type="button"
                        disabled={sendingMenuEmail !== null}
                        onClick={() => handlePushDailyMenuEmail("dinner")}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                      >
                        {sendingMenuEmail === "dinner" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        Push Dinner Menu Email
                      </button>
                    </div>
                  </div>
                  {menuEmailMsg && (
                    <div className={`p-3 rounded-xl text-xs font-bold ${menuEmailMsg.startsWith("✅") ? "bg-green-50 text-green-800 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                      {menuEmailMsg}
                    </div>
                  )}

                  {/* Customer Thali Selections Received Today */}
                  <div className="pt-4 border-t border-border space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-heading font-bold text-foreground">
                        🍛 Today&apos;s Customer Thali Selections ({thaliSelections.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => fetchThaliSelections(creds.u, creds.p)}
                        className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingThaliSelections ? "animate-spin" : ""}`} /> Refresh
                      </button>
                    </div>
                    {thaliSelections.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No custom thali selections submitted today yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {thaliSelections.map((sel: any) => (
                          <div key={sel.id} className="p-3.5 rounded-xl bg-orange-50/50 border border-orange-200 text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-foreground">{sel.customerName}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${sel.mealType === "dinner" ? "bg-indigo-100 text-indigo-800" : "bg-amber-100 text-amber-800"}`}>
                                {sel.mealType}
                              </span>
                            </div>
                            <p className="text-muted-foreground">{sel.customerEmail}{sel.customerPhone ? ` • ${sel.customerPhone}` : ""}</p>
                            <p className="font-semibold text-orange-950">Sabjis: {(sel.selectedSabjis || []).join(", ")}</p>
                            {sel.breadOrRice && <p className="text-foreground/80">Base: {sel.breadOrRice}</p>}
                            {sel.extras?.length > 0 && <p className="text-emerald-800">Extras: {sel.extras.join(", ")}</p>}
                            {sel.notes && <p className="italic text-muted-foreground">Note: {sel.notes}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {(["yesterdayMenu", "todayMenu"] as const).map((dayKey) => (
                  <div key={dayKey} className="bg-white rounded-2xl border border-border p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-6">
                      <h2 className="text-xl font-heading font-bold text-foreground">
                        {dayKey === "yesterdayMenu" ? "📅 Yesterday's Menu" : "📅 Today's Menu"}
                      </h2>
                      <button
                        onClick={() => {
                          const newItem = { id: `${dayKey}-${Date.now()}`, title: "New Item", price: 100, image: "", badge: "", items: ["Item 1"], disabled: false };
                          setData((d: SiteData) => ({ ...d, [dayKey]: [...(d[dayKey] || []), newItem] }));
                        }}
                        className="flex items-center gap-2 bg-primary/10 text-primary px-4 py-2 rounded-lg text-sm font-subheading font-bold hover:bg-primary/20 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Add Item
                      </button>
                    </div>
                    <div className="space-y-4">
                      {(data[dayKey] || []).map((item: any, idx: number) => (
                        <MenuItemEditor
                          key={item.id}
                          item={item}
                          creds={creds}
                          onChange={(updated: any) => {
                            setData((d: SiteData) => {
                              const arr = [...d[dayKey]];
                              arr[idx] = updated;
                              return { ...d, [dayKey]: arr };
                            });
                          }}
                          onDelete={() => {
                            setData((d: SiteData) => ({ ...d, [dayKey]: d[dayKey].filter((_: any, i: number) => i !== idx) }));
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── CATALOG TAB ── */}
            {activeTab === "catalog" && (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-heading font-bold text-foreground">📚 Full Menu Catalog</h2>
                  <button
                    onClick={() => {
                      const newItem = { id: `item-${Date.now()}`, section: "veg-meals", subcategory: "", title: "New Item", price: 100, originalPrice: 0, discount: "", image: "", badge: "", items: ["Item 1"], extras: [], disabled: false };
                      setData((d: SiteData) => ({ ...d, allMenuItems: [...(d.allMenuItems || []), newItem] }));
                    }}
                    className="flex items-center gap-2 bg-primary/10 text-primary px-4 py-2 rounded-lg text-sm font-subheading font-bold hover:bg-primary/20 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </div>
                <div className="space-y-8">
                  {["veg-meals", "food-combos", "mumma-chinese", "non-veg", "parathas", "diet-foods"].map(sectionKey => {
                    const sectionItems = (data.allMenuItems || []).filter((item: any) => item.section === sectionKey);
                    if (sectionItems.length === 0) return null;
                    return (
                      <div key={sectionKey} className="border border-border rounded-xl p-4">
                        <h3 className="font-heading font-bold text-foreground mb-4 capitalize bg-gray-100 px-3 py-2 rounded-lg">Section: {sectionKey.replace("-", " ")}</h3>
                        <div className="space-y-4">
                          {sectionItems.map((item: any) => {
                            const originalIdx = data.allMenuItems.findIndex((x: any) => x.id === item.id);
                            return (
                              <CatalogItemEditor
                                key={item.id}
                                item={item}
                                creds={creds}
                                onChange={(updated: any) => {
                                  setData((d: SiteData) => {
                                    const arr = [...d.allMenuItems];
                                    arr[originalIdx] = updated;
                                    return { ...d, allMenuItems: arr };
                                  });
                                }}
                                onDelete={() => {
                                  setData((d: SiteData) => ({ ...d, allMenuItems: d.allMenuItems.filter((_: any, i: number) => i !== originalIdx) }));
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── CATEGORIES TAB ── */}
            {activeTab === "categories" && (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-heading font-bold text-foreground">🏠 Home Page Categories</h2>
                  <button
                    onClick={() => {
                      const newCat = { id: `cat-${Date.now()}`, title: "New Category", desc: "Description", href: "/menu", image: "", badge: "", disabled: false };
                      setData((d: SiteData) => ({ ...d, categories: [...(d.categories || []), newCat] }));
                    }}
                    className="flex items-center gap-2 bg-primary/10 text-primary px-4 py-2 rounded-lg text-sm font-subheading font-bold hover:bg-primary/20 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add Category
                  </button>
                </div>
                <div className="space-y-4">
                  {(data.categories || []).map((cat: any, idx: number) => (
                    <div key={cat.id} className="border border-border rounded-xl p-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <Field label="Title" value={cat.title} onChange={v => updateArr("categories", idx, "title", v, setData)} />
                        <Field label="Description" value={cat.desc} onChange={v => updateArr("categories", idx, "desc", v, setData)} />
                        <Field label="Link (href)" value={cat.href} onChange={v => updateArr("categories", idx, "href", v, setData)} />
                        <Field label="Image URL" value={cat.image} onChange={v => updateArr("categories", idx, "image", v, setData)} />
                        <Field label="Badge (optional)" value={cat.badge || ""} onChange={v => updateArr("categories", idx, "badge", v, setData)} />
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-subheading text-foreground">Coming Soon</span>
                          <button type='button' onClick={() => updateArr("categories", idx, "disabled", !cat.disabled, setData)}>
                            {cat.disabled
                              ? <ToggleRight className="w-8 h-8 text-primary" />
                              : <ToggleLeft className="w-8 h-8 text-muted-foreground" />}
                          </button>
                          <span className={`text-xs font-subheading ${cat.disabled ? "text-primary font-bold" : "text-muted-foreground"}`}>
                            {cat.disabled ? "Coming Soon ON" : "Coming Soon OFF"}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => setData((d: SiteData) => ({ ...d, categories: d.categories.filter((_: any, i: number) => i !== idx) }))}
                        className="mt-3 flex items-center gap-1 text-red-500 text-xs font-subheading hover:underline"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── HERO TAB ── */}
            {activeTab === "hero" && (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm space-y-4">
                <h2 className="text-xl font-heading font-bold text-foreground mb-2">🏠 Hero Section</h2>
                <Field label="Main Headline" value={data.hero?.headline || ""} onChange={v => setData((d: SiteData) => ({ ...d, hero: { ...d.hero, headline: v } }))} />
                <Field label="Headline Highlight (coloured text)" value={data.hero?.headlineHighlight || ""} onChange={v => setData((d: SiteData) => ({ ...d, hero: { ...d.hero, headlineHighlight: v } }))} />
                <Field label="Tagline Line 1" value={data.hero?.tagline1 || ""} onChange={v => setData((d: SiteData) => ({ ...d, hero: { ...d.hero, tagline1: v } }))} />
                <Field label="Tagline Line 2" value={data.hero?.tagline2 || ""} onChange={v => setData((d: SiteData) => ({ ...d, hero: { ...d.hero, tagline2: v } }))} />
                <Field label="Tagline Line 3" value={data.hero?.tagline3 || ""} onChange={v => setData((d: SiteData) => ({ ...d, hero: { ...d.hero, tagline3: v } }))} />
                <Field label="Delivery Note (bottom text)" value={data.hero?.deliveryNote || ""} onChange={v => setData((d: SiteData) => ({ ...d, hero: { ...d.hero, deliveryNote: v } }))} />
              </div>
            )}

            {/* ── SUBSCRIPTION PLANS TAB ── */}
            {activeTab === "subscription" && (
              <SubscriptionPlansTab data={data} setData={setData} />
            )}

            {/* ── EMAIL TEMPLATES & T&C TAB ── */}
            {activeTab === "emailterms" && (
              <EmailAndTermsTab
                data={data}
                setData={setData}
                creds={creds}
                users={users}
                subs={customerSubs}
              />
            )}

            {/* ── ORDER FORM TAB ── */}
            {activeTab === "orderform" && (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm space-y-6">
                <h2 className="text-xl font-heading font-bold text-foreground">📋 Order Form Settings</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field label="Form Title" value={data.orderForm?.title || ""} onChange={v => setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, title: v } }))} />
                  <Field label="Form Subtitle" value={data.orderForm?.subtitle || ""} onChange={v => setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, subtitle: v } }))} />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-heading font-bold text-foreground">Form Fields</h3>
                    <button
                      onClick={() => {
                        const newField = { id: `field-${Date.now()}`, label: "New Field", type: "text", placeholder: "", required: false };
                        setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields: [...(d.orderForm?.fields || []), newField] } }));
                      }}
                      className="flex items-center gap-2 bg-primary/10 text-primary px-3 py-1.5 rounded-lg text-sm font-subheading font-bold hover:bg-primary/20 transition-colors"
                    >
                      <Plus className="w-4 h-4" /> Add Field
                    </button>
                  </div>
                  <div className="space-y-3">
                    {(data.orderForm?.fields || []).map((field: any, idx: number) => (
                      <div key={field.id} className="border border-border rounded-xl p-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-2">
                          <Field label="Field Label" value={field.label} onChange={v => {
                            const fields = [...data.orderForm.fields];
                            fields[idx] = { ...fields[idx], label: v };
                            setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields } }));
                          }} />
                          <div>
                            <label className="block text-xs font-subheading font-medium text-foreground mb-1">Field Type</label>
                            <select
                              className="w-full border border-border rounded-lg px-3 py-2 text-sm font-subheading focus:outline-none"
                              value={field.type}
                              onChange={e => {
                                const fields = [...data.orderForm.fields];
                                fields[idx] = { ...fields[idx], type: e.target.value };
                                setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields } }));
                              }}
                            >
                              <option value="text">Text</option>
                              <option value="tel">Phone</option>
                              <option value="email">Email</option>
                              <option value="textarea">Text Area</option>
                              <option value="select">Dropdown</option>
                            </select>
                          </div>
                          <Field label="Placeholder" value={field.placeholder || ""} onChange={v => {
                            const fields = [...data.orderForm.fields];
                            fields[idx] = { ...fields[idx], placeholder: v };
                            setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields } }));
                          }} />
                          <div className="flex items-end gap-3 pb-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-subheading text-foreground">Required</span>
                              <button type='button' onClick={() => {
                                const fields = [...data.orderForm.fields];
                                fields[idx] = { ...fields[idx], required: !fields[idx].required };
                                setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields } }));
                              }}>
                                {field.required ? <ToggleRight className="w-6 h-6 text-primary" /> : <ToggleLeft className="w-6 h-6 text-muted-foreground" />}
                              </button>
                            </div>
                            <button type='button' onClick={() => {
                              const fields = data.orderForm.fields.filter((_: any, i: number) => i !== idx);
                              setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields } }));
                            }} className="text-red-500 hover:text-red-600">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        {field.type === "select" && (
                          <div>
                            <label className="block text-xs font-subheading font-medium text-foreground mb-1">Options (comma separated)</label>
                            <input
                              className="w-full border border-border rounded-lg px-3 py-2 text-sm font-subheading focus:outline-none"
                              value={(field.options || []).join(", ")}
                              onChange={e => {
                                const fields = [...data.orderForm.fields];
                                fields[idx] = { ...fields[idx], options: e.target.value.split(",").map((s: string) => s.trim()) };
                                setData((d: SiteData) => ({ ...d, orderForm: { ...d.orderForm, fields } }));
                              }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── SETTINGS TAB ── */}
            {activeTab === "settings" && (
              <div className="bg-white rounded-2xl border border-border p-6 shadow-sm space-y-4">
                <h2 className="text-xl font-heading font-bold text-foreground mb-2">⚙️ Site Settings</h2>
                <div className="space-y-6">
                  {/* Paneer Availability */}
                  <div className="bg-white rounded-2xl border border-border p-6 shadow-sm">
                    <h2 className="text-xl font-heading font-bold text-foreground mb-6">Special Options</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Lunch Paneer */}
                      <div className="flex flex-col gap-3 p-4 bg-muted/30 rounded-xl border border-border">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-heading font-bold text-foreground">Paneer (Lunch)</h3>
                            <p className="text-xs text-muted-foreground mt-1">Available for Lunch thalis (₹99)</p>
                          </div>
                          <button
                            onClick={() => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, paneerAvailableLunch: !d.settings?.paneerAvailableLunch } }))}
                            className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${data.settings?.paneerAvailableLunch ? 'bg-primary' : 'bg-gray-300'}`}
                          >
                            <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${data.settings?.paneerAvailableLunch ? 'translate-x-6' : ''}`} />
                          </button>
                        </div>
                        {data.settings?.paneerAvailableLunch && (
                          <input 
                            type="text" 
                            placeholder="e.g. Shahi Paneer" 
                            value={data.settings?.paneerNameLunch || ""}
                            onChange={e => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, paneerNameLunch: e.target.value } }))}
                            className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary"
                          />
                        )}
                      </div>
                      
                      {/* Dinner Paneer */}
                      <div className="flex flex-col gap-3 p-4 bg-muted/30 rounded-xl border border-border">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-heading font-bold text-foreground">Paneer (Dinner)</h3>
                            <p className="text-xs text-muted-foreground mt-1">Available for Dinner thalis (₹99)</p>
                          </div>
                          <button
                            onClick={() => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, paneerAvailableDinner: !d.settings?.paneerAvailableDinner } }))}
                            className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${data.settings?.paneerAvailableDinner ? 'bg-primary' : 'bg-gray-300'}`}
                          >
                            <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${data.settings?.paneerAvailableDinner ? 'translate-x-6' : ''}`} />
                          </button>
                        </div>
                        {data.settings?.paneerAvailableDinner && (
                          <input 
                            type="text" 
                            placeholder="e.g. Kadai Paneer" 
                            value={data.settings?.paneerNameDinner || ""}
                            onChange={e => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, paneerNameDinner: e.target.value } }))}
                            className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Phone Number (with country code, no +)" value={data.settings?.phone || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, phone: v } }))} />
                  <Field label="WhatsApp Number (with country code, no +)" value={data.settings?.whatsapp || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, whatsapp: v } }))} />
                  <Field label="Location / Address" value={data.settings?.location || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, location: v } }))} />
                  <Field label="Business Hours" value={data.settings?.hours || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, hours: v } }))} />
                  <Field label="Delivery Charge Range (e.g. ₹10 – ₹30)" value={data.settings?.deliveryRange || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, deliveryRange: v } }))} />
                  <Field label="Delivery Radius (e.g. 5-7 KM)" value={data.settings?.deliveryRadius || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, deliveryRadius: v } }))} />
                  <Field label="Service Areas (e.g. Sectors 106, 133, 135)" value={data.settings?.serviceAreas || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, serviceAreas: v } }))} />
                  <Field label="UPI ID (for online payments)" value={data.settings?.upiId || ""} onChange={v => setData((d: SiteData) => ({ ...d, settings: { ...d.settings, upiId: v } }))} />
                </div>
                </div>
              </div>
            )}

          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── ADD OFFLINE SUBSCRIBER MODAL ── */}
      {/* ── ADD OFFLINE SUBSCRIBER MODAL ── */}
      <AnimatePresence>
        {showOfflineModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4"
            onClick={(e) => e.target === e.currentTarget && setShowOfflineModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-4 border-b border-border mb-6">
                <div>
                  <h3 className="text-xl font-heading font-bold text-foreground flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-primary" /> Create Offline Subscription
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Manually register an offline customer subscription</p>
                </div>
                <button onClick={() => setShowOfflineModal(false)} className="p-2 rounded-full hover:bg-gray-100">
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>

              <form onSubmit={handleAddOfflineSubscriber} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Customer Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Vikram Sharma"
                      value={offlineForm.customerName}
                      onChange={e => setOfflineForm({ ...offlineForm, customerName: e.target.value })}
                      className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Customer Phone *</label>
                    <input
                      type="tel"
                      required
                      placeholder="e.g. 9876543210"
                      value={offlineForm.customerPhone}
                      onChange={e => setOfflineForm({ ...offlineForm, customerPhone: e.target.value })}
                      className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">Email (Optional, sends activation email & enables login)</label>
                  <input
                    type="email"
                    placeholder="e.g. customer@gmail.com"
                    value={offlineForm.customerEmail}
                    onChange={e => setOfflineForm({ ...offlineForm, customerEmail: e.target.value })}
                    className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                {/* BASE PLAN SELECTION (INCL. BASIC 12 MEALS & DYNAMIC ADMIN PLANS) */}
                <div className="space-y-2 bg-gray-50 p-4 rounded-2xl border border-border">
                  <label className="block text-xs font-bold text-foreground uppercase tracking-wider">
                    Select Subscription Plan *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {getCanonicalPlans(data?.subscriptionPlans, data?.plansSeedVersion).map((bp: any) => (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => {
                          const isFull = bp.basePlan === "full";
                          setOfflineForm({
                            ...offlineForm,
                            planId: bp.id,
                            basePlan: (bp.basePlan || "custom") as any,
                            hasBreakfastAddon: isFull || bp.allowBreakfastAddon === false ? false : offlineForm.hasBreakfastAddon,
                          });
                        }}
                        className={`p-3 rounded-xl text-left border-2 transition-all ${
                          (offlineForm.planId ? offlineForm.planId === bp.id : offlineForm.basePlan === bp.basePlan)
                            ? "border-primary bg-primary/5 shadow-xs"
                            : "border-border bg-white hover:bg-gray-100"
                        }`}
                      >
                        <p className="font-bold text-xs text-foreground">{bp.name}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">{bp.duration}</p>
                        <p className="text-xs font-black text-primary mt-1">₹{bp.price}</p>
                      </button>
                    ))}
                  </div>

                  {offlineForm.basePlan === "basic" && (
                    <div className="pt-2 flex items-center gap-3 text-xs">
                      <span className="font-bold text-foreground">Preferred Meal Slot:</span>
                      <select
                        value={offlineForm.mealSlot}
                        onChange={(e) => setOfflineForm({ ...offlineForm, mealSlot: e.target.value as any })}
                        className="border border-border rounded-lg px-2.5 py-1 bg-white font-bold"
                      >
                        <option value="lunch">🍱 Lunch (12:30–2:00 PM)</option>
                        <option value="dinner">🍽️ Dinner (8:00–9:30 PM)</option>
                      </select>
                    </div>
                  )}

                  {/* BREAKFAST ADD-ON OR INCLUDED NOTICE */}
                  <div className="pt-2 border-t border-border/80">
                    {offlineForm.basePlan === "full" ? (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                        <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                          ✓ Breakfast Included in Complete Plan
                        </p>
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          Includes 26 Breakfast, 26 Lunch, and 30 Dinner meals (82 total meals).
                        </p>
                      </div>
                    ) : (
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-white border border-border cursor-pointer hover:bg-amber-50/50 transition-colors">
                        <input
                          type="checkbox"
                          checked={offlineForm.hasBreakfastAddon}
                          onChange={e => setOfflineForm({ ...offlineForm, hasBreakfastAddon: e.target.checked })}
                          className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary"
                        />
                        <div>
                          <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                            🥐 Add Breakfast (Add-on Only) <span className="text-primary font-black">+₹1,620</span>
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Adds 26 Breakfast meals (56-day validity) attached to the selected base plan.
                          </p>
                        </div>
                      </label>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Start Date *</label>
                    <input
                      type="date"
                      required
                      value={offlineForm.startDate}
                      onChange={e => setOfflineForm({ ...offlineForm, startDate: e.target.value })}
                      className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Payment Status</label>
                    <select
                      value={offlineForm.paymentStatus}
                      onChange={e => setOfflineForm({ ...offlineForm, paymentStatus: e.target.value })}
                      className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary bg-white"
                    >
                      <option value="paid">✅ Paid (Cash / UPI)</option>
                      <option value="pending">⏳ Pending Payment</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Payment Method</label>
                    <select
                      value={offlineForm.paymentMethod}
                      onChange={e => setOfflineForm({ ...offlineForm, paymentMethod: e.target.value })}
                      className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary bg-white"
                    >
                      <option value="Cash">Cash in Hand</option>
                      <option value="UPI">UPI Transfer</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">Transaction / UTR Reference (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. UPI UTR 123456789012"
                    value={offlineForm.utr}
                    onChange={e => setOfflineForm({ ...offlineForm, utr: e.target.value })}
                    className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary font-mono"
                  />
                </div>

                {/* Separate Delivery Address Toggle for Multi-Meal Plans */}
                {(offlineForm.basePlan === "full" || offlineForm.basePlan === "lunch_and_dinner" || offlineForm.hasBreakfastAddon) && (
                  <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-3.5 space-y-1.5">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={offlineForm.separateAddresses}
                        onChange={e => setOfflineForm({ ...offlineForm, separateAddresses: e.target.checked })}
                        className="w-4 h-4 rounded text-primary focus:ring-primary"
                      />
                      <span className="text-xs font-bold text-amber-950">
                        📍 Deliver meals to different addresses (e.g., Office for Lunch, Home for Dinner)
                      </span>
                    </label>
                    <p className="text-[11px] text-amber-800/90 pl-6.5">
                      Enable this to configure distinct delivery locations for morning breakfast, afternoon lunch, and dinner.
                    </p>
                  </div>
                )}

                {!offlineForm.separateAddresses ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-foreground mb-1">Building / Society Address *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Tower 3, Flat 502, ATS Village"
                        value={offlineForm.address}
                        onChange={e => setOfflineForm({ ...offlineForm, address: e.target.value })}
                        className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-foreground mb-1">Sector *</label>
                        <select
                          value={offlineForm.sector}
                          onChange={e => setOfflineForm({ ...offlineForm, sector: e.target.value })}
                          className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary bg-white"
                        >
                          {SECTOR_OPTIONS.map(s => (
                            <option key={s.value} value={s.value}>{s.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-foreground mb-1">Deliver To</label>
                        <select
                          value={offlineForm.deliveryType}
                          onChange={e => setOfflineForm({ ...offlineForm, deliveryType: e.target.value })}
                          className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary bg-white"
                        >
                          <option>Office Gate</option>
                          <option>Main Gate of House</option>
                          <option>Doorstep</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-foreground mb-1">Preferred Time</label>
                        <select
                          value={offlineForm.deliveryTime}
                          onChange={e => setOfflineForm({ ...offlineForm, deliveryTime: e.target.value })}
                          className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary bg-white"
                        >
                          <option>Lunch (12:30 - 2 PM)</option>
                          <option>Dinner (8:00 - 9:30 PM)</option>
                          <option>Morning (9 - 10 AM)</option>
                        </select>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-4 pt-1">
                    {/* Breakfast Address */}
                    {(offlineForm.basePlan === "full" || offlineForm.hasBreakfastAddon) && (
                      <div className="border-2 border-orange-200 bg-orange-50/40 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center gap-2 pb-1 border-b border-orange-200">
                          <span className="text-base">🥐</span>
                          <h4 className="text-xs font-bold text-orange-950 uppercase tracking-wider">Breakfast Delivery Address</h4>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-foreground mb-1">Address / Society *</label>
                          <input
                            type="text"
                            placeholder="e.g. Tower B, Flat 402, Prateek Edifice"
                            value={offlineForm.breakfastDelivery.address}
                            onChange={e => setOfflineForm({
                              ...offlineForm,
                              breakfastDelivery: { ...offlineForm.breakfastDelivery, address: e.target.value }
                            })}
                            className="w-full border border-border bg-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-foreground mb-1">Sector *</label>
                            <select
                              value={offlineForm.breakfastDelivery.sector}
                              onChange={e => setOfflineForm({
                                ...offlineForm,
                                breakfastDelivery: { ...offlineForm.breakfastDelivery, sector: e.target.value }
                              })}
                              className="w-full border border-border bg-white rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary"
                            >
                              {SECTOR_OPTIONS.map(s => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-foreground mb-1">Deliver To</label>
                            <select
                              value={offlineForm.breakfastDelivery.deliveryType}
                              onChange={e => setOfflineForm({
                                ...offlineForm,
                                breakfastDelivery: { ...offlineForm.breakfastDelivery, deliveryType: e.target.value }
                              })}
                              className="w-full border border-border bg-white rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary"
                            >
                              <option>Doorstep</option>
                              <option>Main Gate of House</option>
                              <option>Office Gate</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Lunch Address */}
                    {offlineForm.basePlan !== "dinner" && (
                      <div className="border-2 border-amber-200 bg-amber-50/40 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center gap-2 pb-1 border-b border-amber-200">
                          <span className="text-base">🍱</span>
                          <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider">Lunch Delivery Address</h4>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-foreground mb-1">Office / Tower / Building *</label>
                          <input
                            type="text"
                            placeholder="e.g. Candor TechSpace, Tower 4, Gate 2"
                            value={offlineForm.lunchDelivery.address}
                            onChange={e => setOfflineForm({
                              ...offlineForm,
                              lunchDelivery: { ...offlineForm.lunchDelivery, address: e.target.value }
                            })}
                            className="w-full border border-border bg-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-foreground mb-1">Sector *</label>
                            <select
                              value={offlineForm.lunchDelivery.sector}
                              onChange={e => setOfflineForm({
                                ...offlineForm,
                                lunchDelivery: { ...offlineForm.lunchDelivery, sector: e.target.value }
                              })}
                              className="w-full border border-border bg-white rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary"
                            >
                              {SECTOR_OPTIONS.map(s => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-foreground mb-1">Deliver To</label>
                            <select
                              value={offlineForm.lunchDelivery.deliveryType}
                              onChange={e => setOfflineForm({
                                ...offlineForm,
                                lunchDelivery: { ...offlineForm.lunchDelivery, deliveryType: e.target.value }
                              })}
                              className="w-full border border-border bg-white rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary"
                            >
                              <option>Office Gate</option>
                              <option>Main Gate of House</option>
                              <option>Doorstep</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Dinner Address */}
                    {offlineForm.basePlan !== "lunch" && (
                      <div className="border-2 border-indigo-200 bg-indigo-50/40 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center gap-2 pb-1 border-b border-indigo-200">
                          <span className="text-base">🍽️</span>
                          <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wider">Dinner Delivery Address</h4>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-foreground mb-1">Home / Flat / Society *</label>
                          <input
                            type="text"
                            placeholder="e.g. Ridge Residency, Flat 1507, Tower M"
                            value={offlineForm.dinnerDelivery.address}
                            onChange={e => setOfflineForm({
                              ...offlineForm,
                              dinnerDelivery: { ...offlineForm.dinnerDelivery, address: e.target.value }
                            })}
                            className="w-full border border-border bg-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-foreground mb-1">Sector *</label>
                            <select
                              value={offlineForm.dinnerDelivery.sector}
                              onChange={e => setOfflineForm({
                                ...offlineForm,
                                dinnerDelivery: { ...offlineForm.dinnerDelivery, sector: e.target.value }
                              })}
                              className="w-full border border-border bg-white rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary"
                            >
                              {SECTOR_OPTIONS.map(s => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-foreground mb-1">Deliver To</label>
                            <select
                              value={offlineForm.dinnerDelivery.deliveryType}
                              onChange={e => setOfflineForm({
                                ...offlineForm,
                                dinnerDelivery: { ...offlineForm.dinnerDelivery, deliveryType: e.target.value }
                              })}
                              className="w-full border border-border bg-white rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary"
                            >
                              <option>Doorstep</option>
                              <option>Main Gate of House</option>
                              <option>Office Gate</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">Special Notes</label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Paid in person on 28 Aug"
                    value={offlineForm.notes}
                    onChange={e => setOfflineForm({ ...offlineForm, notes: e.target.value })}
                    className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary resize-none"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setShowOfflineModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold text-muted-foreground hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingOffline}
                    className="px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-bold shadow-md hover:bg-primary/90 flex items-center gap-2 disabled:opacity-60"
                  >
                    {submittingOffline ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    <span>Create Subscription</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── LOG DAILY DELIVERY MODAL ── */}
      <AnimatePresence>
        {showDeliveryModal && activeSubForDelivery && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4"
            onClick={(e) => e.target === e.currentTarget && setShowDeliveryModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-border mb-5">
                <div>
                  <h3 className="text-lg font-heading font-bold text-foreground flex items-center gap-2">
                    <Utensils className="w-5 h-5 text-primary" /> Record Daily Delivery
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    For {activeSubForDelivery.customerName || activeSubForDelivery.planName}
                  </p>
                </div>
                <button onClick={() => setShowDeliveryModal(false)} className="p-2 rounded-full hover:bg-gray-100">
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>

              <form onSubmit={handleLogDelivery} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">Delivery Date</label>
                  <input
                    type="date"
                    required
                    value={deliveryForm.date}
                    onChange={e => setDeliveryForm({ ...deliveryForm, date: e.target.value })}
                    className="w-full border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">Meal to Record</label>
                  <select
                    value={deliveryForm.mealType}
                    onChange={e => setDeliveryForm({ ...deliveryForm, mealType: e.target.value as any })}
                    className="w-full border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary bg-white font-bold"
                  >
                    <option value="all">✨ All Included Meals</option>
                    <option value="breakfast">🥐 Breakfast</option>
                    <option value="lunch">🍱 Lunch</option>
                    <option value="dinner">🍽️ Dinner</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Delivery Status</label>
                    <select
                      value={deliveryForm.status}
                      onChange={e => setDeliveryForm({ ...deliveryForm, status: e.target.value })}
                      className="w-full border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary bg-white font-bold"
                    >
                      <option value="delivered">✅ Delivered</option>
                      <option value="skipped">⏸️ Skipped</option>
                      <option value="issue">❌ Issue</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">Meal Count (Qty)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={deliveryForm.quantity}
                      onChange={e => setDeliveryForm({ ...deliveryForm, quantity: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-full border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">Kitchen / Driver Notes</label>
                  <input
                    type="text"
                    placeholder="e.g. Delivered at 1:15 PM to guard / Customer requested skip"
                    value={deliveryForm.notes}
                    onChange={e => setDeliveryForm({ ...deliveryForm, notes: e.target.value })}
                    className="w-full border border-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                {activeSubForDelivery.customerEmail && (
                  <label className="flex items-center gap-2 pt-1 text-xs font-medium text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={deliveryForm.notifyCustomer}
                      onChange={e => setDeliveryForm({ ...deliveryForm, notifyCustomer: e.target.checked })}
                      className="w-4 h-4 rounded text-primary focus:ring-primary"
                    />
                    <span>Email delivery update to {activeSubForDelivery.customerEmail}</span>
                  </label>
                )}

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setShowDeliveryModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold text-muted-foreground hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingDelivery}
                    className="px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-bold shadow-md hover:bg-primary/90 flex items-center gap-2 disabled:opacity-60"
                  >
                    {submittingDelivery ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Save Delivery Log</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── ADMIN EDIT ORDER CUSTOMER / ADDRESS MODAL ── */}
      <AnimatePresence>
        {editingOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-[105] flex items-center justify-center p-4"
            onClick={(e) => e.target === e.currentTarget && setEditingOrder(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
                <h3 className="text-lg font-heading font-bold text-foreground">Edit Order Details ({editingOrder.orderNumber})</h3>
                <button type="button" onClick={() => setEditingOrder(null)} className="p-1.5 rounded-full hover:bg-gray-100"><X className="w-4 h-4" /></button>
              </div>
              <form onSubmit={handleSaveOrderEdit} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">Customer Name</label>
                  <input type="text" required value={editingOrder.customerName || ""} onChange={e => setEditingOrder({ ...editingOrder, customerName: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Customer Email</label>
                  <input type="email" value={editingOrder.customerEmail || ""} onChange={e => setEditingOrder({ ...editingOrder, customerEmail: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Phone</label>
                  <input type="tel" required value={editingOrder.customerPhone || ""} onChange={e => setEditingOrder({ ...editingOrder, customerPhone: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold mb-1">Sector</label>
                    <select value={editingOrder.sector || "106"} onChange={e => setEditingOrder({ ...editingOrder, sector: e.target.value })} className="w-full border border-border rounded-xl px-2.5 py-2 bg-white">
                      {SECTOR_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Landmark</label>
                    <input type="text" value={editingOrder.landmark || ""} onChange={e => setEditingOrder({ ...editingOrder, landmark: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Delivery Address</label>
                  <input type="text" required value={editingOrder.address || ""} onChange={e => setEditingOrder({ ...editingOrder, address: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Notes</label>
                  <input type="text" value={editingOrder.notes || ""} onChange={e => setEditingOrder({ ...editingOrder, notes: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setEditingOrder(null)} className="px-4 py-2 rounded-xl border border-border font-bold">Cancel</button>
                  <button type="submit" disabled={savingOrderEdit} className="px-5 py-2 rounded-xl bg-primary text-white font-bold disabled:opacity-50">
                    {savingOrderEdit ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── ADMIN EDIT CUSTOMER ACCOUNT MODAL ── */}
      <AnimatePresence>
        {editingUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-[105] flex items-center justify-center p-4"
            onClick={(e) => e.target === e.currentTarget && setEditingUser(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
                <h3 className="text-lg font-heading font-bold text-foreground">Edit Customer Profile</h3>
                <button type="button" onClick={() => setEditingUser(null)} className="p-1.5 rounded-full hover:bg-gray-100"><X className="w-4 h-4" /></button>
              </div>
              <form onSubmit={handleSaveUserEdit} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">Full Name *</label>
                  <input type="text" required value={editingUser.name || ""} onChange={e => setEditingUser({ ...editingUser, name: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Email Address * (Fix wrong email safely)</label>
                  <input type="email" required value={editingUser.email || ""} onChange={e => setEditingUser({ ...editingUser, email: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Phone Number</label>
                  <input type="tel" value={editingUser.phone || ""} onChange={e => setEditingUser({ ...editingUser, phone: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold mb-1">Sector</label>
                    <select value={editingUser.sector || "106"} onChange={e => setEditingUser({ ...editingUser, sector: e.target.value })} className="w-full border border-border rounded-xl px-2.5 py-2 bg-white">
                      {SECTOR_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Landmark</label>
                    <input type="text" value={editingUser.landmark || ""} onChange={e => setEditingUser({ ...editingUser, landmark: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Saved Address</label>
                  <input type="text" value={editingUser.address || ""} onChange={e => setEditingUser({ ...editingUser, address: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 rounded-xl border border-border font-bold">Cancel</button>
                  <button type="submit" disabled={savingUserEdit} className="px-5 py-2 rounded-xl bg-primary text-white font-bold disabled:opacity-50">
                    {savingUserEdit ? "Saving..." : "Save Customer"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── ADMIN EDIT SUBSCRIBER & PLAN MODAL ── */}
      <AnimatePresence>
        {editingSub && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-[105] flex items-center justify-center p-4"
            onClick={(e) => e.target === e.currentTarget && setEditingSub(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
                <h3 className="text-lg font-heading font-bold text-foreground">Edit Customer &amp; Subscription</h3>
                <button type="button" onClick={() => setEditingSub(null)} className="p-1.5 rounded-full hover:bg-gray-100"><X className="w-4 h-4" /></button>
              </div>
              <form onSubmit={handleSaveSubEdit} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Customer Name *</label>
                    <input type="text" required value={editingSub.customerName || ""} onChange={e => setEditingSub({ ...editingSub, customerName: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Phone *</label>
                    <input type="tel" value={editingSub.customerPhone || ""} onChange={e => setEditingSub({ ...editingSub, customerPhone: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Customer Email (Fix typo / wrong ID)</label>
                  <input type="email" value={editingSub.customerEmail || ""} onChange={e => setEditingSub({ ...editingSub, customerEmail: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Sector</label>
                    <select value={editingSub.sector || "106"} onChange={e => setEditingSub({ ...editingSub, sector: e.target.value })} className="w-full border border-border rounded-xl px-2.5 py-2 bg-white">
                      {SECTOR_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Address</label>
                    <input type="text" value={editingSub.address || ""} onChange={e => setEditingSub({ ...editingSub, address: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-border">
                  <div>
                    <label className="block font-bold mb-1">Plan Name</label>
                    <input type="text" value={editingSub.planName || ""} onChange={e => setEditingSub({ ...editingSub, planName: e.target.value })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Price (₹)</label>
                    <input type="number" value={editingSub.planPrice ?? 0} onChange={e => setEditingSub({ ...editingSub, planPrice: Number(e.target.value) })} className="w-full border border-border rounded-xl px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Status</label>
                    <select value={editingSub.status || "active"} onChange={e => setEditingSub({ ...editingSub, status: e.target.value })} className="w-full border border-border rounded-xl px-2.5 py-2 bg-white font-bold">
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                      <option value="expired">Expired</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block font-bold mb-1">Start Date</label>
                    <input type="date" value={editingSub.startDate || ""} onChange={e => setEditingSub({ ...editingSub, startDate: e.target.value })} className="w-full border border-border rounded-xl px-2 py-2" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">End Date</label>
                    <input type="date" value={editingSub.endDate || ""} onChange={e => setEditingSub({ ...editingSub, endDate: e.target.value })} className="w-full border border-border rounded-xl px-2 py-2" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Total Meals</label>
                    <input type="number" min={1} value={editingSub.totalMeals ?? 0} onChange={e => setEditingSub({ ...editingSub, totalMeals: Number(e.target.value) })} className="w-full border border-border rounded-xl px-2.5 py-2" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Used Meals</label>
                    <input type="number" min={0} value={editingSub.usedMeals ?? 0} onChange={e => setEditingSub({ ...editingSub, usedMeals: Number(e.target.value) })} className="w-full border border-border rounded-xl px-2.5 py-2" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-border">
                  <button type="button" onClick={() => setEditingSub(null)} className="px-4 py-2 rounded-xl border border-border font-bold">Cancel</button>
                  <button type="submit" disabled={savingSubEdit} className="px-5 py-2 rounded-xl bg-primary text-white font-bold disabled:opacity-50">
                    {savingSubEdit ? "Saving..." : "Save Subscription"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Reusable Field Component ──
function Field({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div>
      <label className="block text-xs font-subheading font-medium text-foreground mb-1">{label}</label>
      <input
        type={type}
        className="w-full border border-border rounded-lg px-3 py-2 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}

// ── Image Upload Field ──
function ImageUploadField({ label, value, onChange, creds }: { label: string; value: string; onChange: (v: string) => void; creds: { u: string; p: string } }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/upload?username=${encodeURIComponent(creds.u)}&password=${encodeURIComponent(creds.p)}`, {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (json.success) {
        onChange(json.url);
      } else {
        setError(json.error || "Upload failed");
      }
    } catch {
      setError("Upload failed. Check connection.");
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div>
      <label className="block text-xs font-subheading font-medium text-foreground mb-1">{label}</label>
      <div className="flex gap-2 items-start">
        <div className="flex-1">
          <input
            type="text"
            className="w-full border border-border rounded-lg px-3 py-2 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
            value={value}
            placeholder="Paste URL or upload photo →"
            onChange={e => onChange(e.target.value)}
          />
          {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
        </div>
        {value && (
          <img src={value} alt="preview" className="w-10 h-10 rounded-lg object-cover border border-border shrink-0" />
        )}
        <div className="shrink-0">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-1.5 bg-primary/10 text-primary px-3 py-2 rounded-lg text-xs font-subheading font-bold hover:bg-primary/20 transition-colors whitespace-nowrap"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {uploading ? "Uploading..." : "Upload Photo"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Menu Item Editor ──
function MenuItemEditor({ item, onChange, onDelete, creds }: { item: any; onChange: (v: any) => void; onDelete: () => void; creds: { u: string; p: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between p-4 bg-gray-50 cursor-pointer" onClick={() => setOpen(!open)}>
        <div className="flex items-center gap-3">
          {item.image && <img src={item.image} className="w-10 h-10 rounded-lg object-cover" alt="" />}
          <div>
            <p className="font-subheading font-bold text-foreground text-sm">{item.title || "Untitled"}</p>
            <p className="text-xs text-muted-foreground font-subheading">₹{item.price} {item.disabled ? "• Coming Soon" : "• Active"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type='button' onClick={e => { e.stopPropagation(); onDelete(); }} className="text-red-400 hover:text-red-600 p-1">
            <Trash2 className="w-4 h-4" />
          </button>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Field label="Title" value={item.title} onChange={v => onChange({ ...item, title: v })} />
                <Field label="Price (₹)" value={String(item.price)} type="number" onChange={v => onChange({ ...item, price: Number(v) })} />
                <Field label="Badge (optional)" value={item.badge || ""} onChange={v => onChange({ ...item, badge: v })} />
              </div>
              <ImageUploadField label="Item Photo" value={item.image || ""} onChange={v => onChange({ ...item, image: v })} creds={creds} />
              <div>
                <label className="block text-xs font-subheading font-medium text-foreground mb-1">What&apos;s Included</label>
                <div className="space-y-2">
                  {(item.items || []).map((inc: string, idx: number) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        className="flex-1 border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        value={inc}
                        onChange={(e) => {
                          const newItems = [...(item.items || [])];
                          newItems[idx] = e.target.value;
                          onChange({ ...item, items: newItems });
                        }}
                      />
                      <button type='button' onClick={() => {
                        const newItems = [...(item.items || [])];
                        newItems.splice(idx, 1);
                        onChange({ ...item, items: newItems });
                      }} className="text-red-400 hover:text-red-600 px-2">✕</button>
                    </div>
                  ))}
                  <button type='button' onClick={() => onChange({ ...item, items: [...(item.items || []), ""] })} className="text-xs text-primary font-bold hover:underline">+ Add Item</button>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-xs font-subheading font-medium text-foreground mb-1">Sabji Options (User must select 2)</label>
                <div className="space-y-2">
                  {(item.sabjiOptions || []).map((opt: string, idx: number) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        className="flex-1 border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        value={opt}
                        onChange={(e) => {
                          const newOpts = [...(item.sabjiOptions || [])];
                          newOpts[idx] = e.target.value;
                          onChange({ ...item, sabjiOptions: newOpts });
                        }}
                      />
                      <button type='button' onClick={() => {
                        const newOpts = [...(item.sabjiOptions || [])];
                        newOpts.splice(idx, 1);
                        onChange({ ...item, sabjiOptions: newOpts });
                      }} className="text-red-400 hover:text-red-600 px-2">✕</button>
                    </div>
                  ))}
                  <button type='button' onClick={() => onChange({ ...item, sabjiOptions: [...(item.sabjiOptions || []), ""] })} className="text-xs text-primary font-bold hover:underline">+ Add Sabji Option</button>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-xs font-subheading font-medium text-foreground mb-1">Add-Ons / Extras</label>
                <div className="space-y-2">
                  {(item.extras || []).map((ext: any, idx: number) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        className="flex-[2] border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        placeholder="Name (e.g. Butter Roti)"
                        value={ext.name}
                        onChange={(e) => {
                          const newExt = [...(item.extras || [])];
                          newExt[idx] = { ...newExt[idx], name: e.target.value };
                          onChange({ ...item, extras: newExt });
                        }}
                      />
                      <input
                        className="flex-1 min-w-[80px] border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        placeholder="Price"
                        type="number"
                        value={ext.price}
                        onChange={(e) => {
                          const newExt = [...(item.extras || [])];
                          newExt[idx] = { ...newExt[idx], price: Number(e.target.value) };
                          onChange({ ...item, extras: newExt });
                        }}
                      />
                      <button type='button' onClick={() => {
                        const newExt = [...(item.extras || [])];
                        newExt.splice(idx, 1);
                        onChange({ ...item, extras: newExt });
                      }} className="text-red-400 hover:text-red-600 px-2">✕</button>
                    </div>
                  ))}
                  <button type='button' onClick={() => onChange({ ...item, extras: [...(item.extras || []), { name: "", price: 0 }] })} className="text-xs text-primary font-bold hover:underline">+ Add Extra</button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-subheading text-foreground">Coming Soon (disables ordering)</span>
                <button type='button' onClick={() => onChange({ ...item, disabled: !item.disabled })}>
                  {item.disabled ? <ToggleRight className="w-7 h-7 text-primary" /> : <ToggleLeft className="w-7 h-7 text-muted-foreground" />}
                </button>
                <span className={`text-xs font-subheading ${item.disabled ? "text-primary font-bold" : "text-muted-foreground"}`}>
                  {item.disabled ? "Coming Soon" : "Active"}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Catalog Item Editor ──
function CatalogItemEditor({ item, onChange, onDelete, creds }: { item: any; onChange: (v: any) => void; onDelete: () => void; creds: { u: string; p: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between p-4 bg-gray-50 cursor-pointer" onClick={() => setOpen(!open)}>
        <div className="flex items-center gap-3">
          {item.image && <img src={item.image} className="w-10 h-10 rounded-lg object-cover" alt="" />}
          <div>
            <p className="font-subheading font-bold text-foreground text-sm">{item.title || "Untitled"}</p>
            <p className="text-xs text-muted-foreground font-subheading">
              ₹{item.price} {item.originalPrice ? <span className="line-through text-gray-400">₹{item.originalPrice}</span> : null}
              {" "}{item.disabled ? "• Coming Soon" : "• Active"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type='button' onClick={e => { e.stopPropagation(); onDelete(); }} className="text-red-400 hover:text-red-600 p-1">
            <Trash2 className="w-4 h-4" />
          </button>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                <Field label="Section (do not change)" value={item.section} onChange={v => onChange({ ...item, section: v })} />
                <Field label="Subcategory / Group Name" value={item.subcategory || ""} onChange={v => onChange({ ...item, subcategory: v })} />
                <Field label="Title" value={item.title} onChange={v => onChange({ ...item, title: v })} />
                <Field label="Price (₹)" value={String(item.price)} type="number" onChange={v => onChange({ ...item, price: Number(v) })} />
                <Field label="Original Price (₹)" value={String(item.originalPrice || "")} type="number" onChange={v => onChange({ ...item, originalPrice: Number(v) })} />
                <Field label="Discount (e.g. 15%)" value={item.discount || ""} onChange={v => onChange({ ...item, discount: v })} />
                <Field label="Badge (e.g. Bestseller)" value={item.badge || ""} onChange={v => onChange({ ...item, badge: v })} />
              </div>
              <ImageUploadField label="Item Photo" value={item.image || ""} onChange={v => onChange({ ...item, image: v })} creds={creds} />
              <div>
                <label className="block text-xs font-subheading font-medium text-foreground mb-1">What&apos;s Included</label>
                <div className="space-y-2">
                  {(item.items || []).map((inc: string, idx: number) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        className="flex-1 border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        value={inc}
                        onChange={(e) => {
                          const newItems = [...(item.items || [])];
                          newItems[idx] = e.target.value;
                          onChange({ ...item, items: newItems });
                        }}
                      />
                      <button type='button' onClick={() => {
                        const newItems = [...(item.items || [])];
                        newItems.splice(idx, 1);
                        onChange({ ...item, items: newItems });
                      }} className="text-red-400 hover:text-red-600 px-2">✕</button>
                    </div>
                  ))}
                  <button type='button' onClick={() => onChange({ ...item, items: [...(item.items || []), ""] })} className="text-xs text-primary font-bold hover:underline">+ Add Item</button>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-xs font-subheading font-medium text-foreground mb-1">Sabji Options (User must select 2)</label>
                <div className="space-y-2">
                  {(item.sabjiOptions || []).map((opt: string, idx: number) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        className="flex-1 border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        value={opt}
                        onChange={(e) => {
                          const newOpts = [...(item.sabjiOptions || [])];
                          newOpts[idx] = e.target.value;
                          onChange({ ...item, sabjiOptions: newOpts });
                        }}
                      />
                      <button type='button' onClick={() => {
                        const newOpts = [...(item.sabjiOptions || [])];
                        newOpts.splice(idx, 1);
                        onChange({ ...item, sabjiOptions: newOpts });
                      }} className="text-red-400 hover:text-red-600 px-2">✕</button>
                    </div>
                  ))}
                  <button type='button' onClick={() => onChange({ ...item, sabjiOptions: [...(item.sabjiOptions || []), ""] })} className="text-xs text-primary font-bold hover:underline">+ Add Sabji Option</button>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-xs font-subheading font-medium text-foreground mb-1">Add-Ons / Extras</label>
                <div className="space-y-2">
                  {(item.extras || []).map((ext: any, idx: number) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        className="flex-[2] border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        placeholder="Name (e.g. Butter Roti)"
                        value={ext.name}
                        onChange={(e) => {
                          const newExt = [...(item.extras || [])];
                          newExt[idx] = { ...newExt[idx], name: e.target.value };
                          onChange({ ...item, extras: newExt });
                        }}
                      />
                      <input
                        className="flex-1 min-w-[80px] border border-border rounded-lg px-3 py-1.5 text-sm font-subheading focus:outline-none focus:ring-2 focus:ring-primary/30"
                        placeholder="Price"
                        type="number"
                        value={ext.price}
                        onChange={(e) => {
                          const newExt = [...(item.extras || [])];
                          newExt[idx] = { ...newExt[idx], price: Number(e.target.value) };
                          onChange({ ...item, extras: newExt });
                        }}
                      />
                      <button type='button' onClick={() => {
                        const newExt = [...(item.extras || [])];
                        newExt.splice(idx, 1);
                        onChange({ ...item, extras: newExt });
                      }} className="text-red-400 hover:text-red-600 px-2">✕</button>
                    </div>
                  ))}
                  <button type='button' onClick={() => onChange({ ...item, extras: [...(item.extras || []), { name: "", price: 0 }] })} className="text-xs text-primary font-bold hover:underline">+ Add Extra</button>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-4">
                <span className="text-sm font-subheading text-foreground">Coming Soon (disables ordering)</span>
                <button type='button' onClick={() => onChange({ ...item, disabled: !item.disabled })}>
                  {item.disabled ? <ToggleRight className="w-7 h-7 text-primary" /> : <ToggleLeft className="w-7 h-7 text-muted-foreground" />}
                </button>
                <span className={`text-xs font-subheading ${item.disabled ? "text-primary font-bold" : "text-muted-foreground"}`}>
                  {item.disabled ? "Coming Soon" : "Active"}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Helper ──
function updateArr(key: string, idx: number, field: string, value: any, setData: any) {
  setData((d: any) => {
    const arr = [...d[key]];
    arr[idx] = { ...arr[idx], [field]: value };
    return { ...d, [key]: arr };
  });
}
