"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import QRCode from "react-qr-code";
import { X, Minus, Plus, ShoppingBag, Trash2, MapPin, ChevronDown, CheckCircle, Clock, AlertTriangle, Navigation, RefreshCw, Edit2, BookmarkCheck } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useSiteData } from "@/context/SiteContext";
import { useAuth } from "@/context/AuthContext";
import {
  getDeliveryTimingState,
  getUpcomingOrderDates,
  isAdvanceHalfDeliveryEligible,
  validateScheduledOrderDelivery,
  type TimingState,
} from "@/lib/delivery-timing";
import {
  SECTOR_OPTIONS,
  SECTOR_CHARGES,
  KITCHEN_ORIGIN,
  getDistanceKm,
  getDeliveryChargeByDistance,
  suggestNearestSector,
} from "@/lib/delivery-locations";
import toast from "react-hot-toast";
import { useRouter } from "next/navigation";

export function CartDrawer() {
  const { siteData } = useSiteData();
  const { cart, isCartOpen, setIsCartOpen, removeFromCart, updateQuantity, clearCart, totalPrice, totalItems } = useCart();
  const { user, checkSession } = useAuth();
  const router = useRouter();
  
  const [step, setStep] = useState<"cart" | "form">("cart");
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Real-time IST delivery timing state
  const [timingState, setTimingState] = useState<TimingState>(() => getDeliveryTimingState());
  const upcomingDates = useMemo(() => getUpcomingOrderDates(4), [timingState.currentIstTime]);

  // Track active subscription for 10% discount
  const [hasSubscription, setHasSubscription] = useState(false);

  // Loyalty 5th meal reward state
  const [loyaltyAvailable, setLoyaltyAvailable] = useState(false);
  const [useLoyalty, setUseLoyalty] = useState(false);

  // Swiggy/Zomato-style saved address selection / edit toggle
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [editingAddress, setEditingAddress] = useState<boolean>(false);
  const [sectorManuallyPicked, setSectorManuallyPicked] = useState<boolean>(false);

  const [form, setForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
    sector: user?.sector || "106",
    address: user?.address || "",
    floor: "",
    landmark: user?.landmark || "",
    deliveryType: user?.deliveryType || "Office Gate",
    scheduledDate: upcomingDates[0]?.date || "",
    scheduledSlot: "lunch" as "lunch" | "dinner",
    time: "Lunch (12:30 PM – 2:00 PM)",
    payment: "Cash on Delivery",
    notes: "",
    customFields: {} as Record<string, string>
  });

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    user?.location?.lat && user?.location?.lng ? { lat: user.location.lat, lng: user.location.lng } : null
  );
  const [distance, setDistance] = useState<number | null>(
    user?.location?.lat && user?.location?.lng
      ? getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, user.location.lat, user.location.lng)
      : null
  );
  const [locationError, setLocationError] = useState<string>("");
  const [isLocating, setIsLocating] = useState(false);

  const applySavedAddress = useCallback((addr: any) => {
    setSelectedAddressId(addr.id);
    setForm(f => ({
      ...f,
      name: addr.name || user?.name || f.name,
      phone: addr.phone || user?.phone || f.phone,
      sector: addr.sector || f.sector || "106",
      address: addr.address || "",
      floor: addr.floor || "",
      landmark: addr.landmark || "",
      deliveryType: addr.deliveryType || f.deliveryType || "Office Gate",
    }));
    if (addr.lat && addr.lng) {
      setCoords({ lat: addr.lat, lng: addr.lng });
      setDistance(getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, addr.lat, addr.lng));
      setLocationError("");
    }
    setEditingAddress(false);
  }, [user]);

  const requestLocation = useCallback(() => {
    setLocationError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationError("Geolocation is not supported by your browser.");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const dist = getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, lat, lng);
        setCoords({ lat, lng });
        setDistance(dist);
        if (!sectorManuallyPicked) {
          const nearest = suggestNearestSector(lat, lng);
          setForm(f => ({ ...f, sector: nearest.value }));
        }
        setLocationError("");
        setIsLocating(false);
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location access denied. Please allow Location permission in your browser settings to place an order."
            : "Could not fetch your GPS location. Please enable GPS/Location and tap Retry.";
        setCoords(null);
        setDistance(null);
        setLocationError(msg);
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }, [sectorManuallyPicked]);

  // Prefill customer saved details automatically whenever user logs in or opens cart (like Swiggy/Zomato)
  useEffect(() => {
    if (!user) return;
    const savedList = user.savedAddresses || [];
    const defaultAddr = savedList.find(a => a.id === user.defaultAddressId) || savedList[0];
    if (defaultAddr) {
      setSelectedAddressId(defaultAddr.id);
      setForm(f => ({
        ...f,
        name: f.name || defaultAddr.name || user.name || "",
        phone: f.phone || defaultAddr.phone || user.phone || "",
        sector: defaultAddr.sector || user.sector || f.sector || "106",
        address: f.address || defaultAddr.address || user.address || "",
        floor: f.floor || defaultAddr.floor || "",
        landmark: f.landmark || defaultAddr.landmark || user.landmark || "",
        deliveryType: defaultAddr.deliveryType || user.deliveryType || f.deliveryType,
      }));
      if (!coords && defaultAddr.lat && defaultAddr.lng) {
        setCoords({ lat: defaultAddr.lat, lng: defaultAddr.lng });
        setDistance(getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, defaultAddr.lat, defaultAddr.lng));
      }
    } else {
      setForm(f => ({
        ...f,
        name: f.name || user.name || "",
        phone: f.phone || user.phone || "",
        sector: f.sector || user.sector || "106",
        address: f.address || user.address || "",
        landmark: f.landmark || user.landmark || "",
        deliveryType: f.deliveryType || user.deliveryType || "Office Gate",
      }));
      if (!coords && user.location?.lat && user.location?.lng) {
        setCoords({ lat: user.location.lat, lng: user.location.lng });
        setDistance(getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, user.location.lat, user.location.lng));
      }
    }
  }, [user, isCartOpen]);

  // Live timer to update delivery time dynamically every 30 seconds
  useEffect(() => {
    const updateTiming = () => {
      const newState = getDeliveryTimingState();
      setTimingState(newState);
    };
    updateTiming();
    const interval = setInterval(updateTiming, 30000);
    return () => clearInterval(interval);
  }, []);

  // Update default scheduled date & slot based on live availability
  useEffect(() => {
    if (!isCartOpen) return;
    const todayDate = upcomingDates[0]?.date;
    const tomorrowDate = upcomingDates[1]?.date;
    if (!form.scheduledDate && todayDate) {
      const initDate = timingState.isAnyOrderingOpen ? todayDate : (tomorrowDate || todayDate);
      const initSlot: "lunch" | "dinner" =
        initDate === todayDate
          ? (timingState.lunch.isAvailable ? "lunch" : "dinner")
          : "lunch";
      const timeLabel =
        initDate === todayDate
          ? (initSlot === "lunch" ? timingState.lunch.orderValue : timingState.dinner.orderValue)
          : `${initSlot === "lunch" ? "Lunch (12:30 PM – 2:00 PM)" : "Dinner (8:00 PM – 9:30 PM)"} • ${initDate}`;
      setForm(f => ({ ...f, scheduledDate: initDate, scheduledSlot: initSlot, time: timeLabel }));
    }
  }, [isCartOpen, timingState, upcomingDates]);

  // Fetch subscription status & loyalty reward to show discount in cart
  useEffect(() => {
    if (user && isCartOpen) {
      fetch("/api/account/subscription")
        .then(res => res.json())
        .then(data => {
          if (data.subscription && data.subscription.status === 'active') {
            setHasSubscription(true);
          }
        })
        .catch(() => {});

      fetch("/api/loyalty")
        .then(res => res.json())
        .then(data => {
          if (data.loyalty && data.loyalty.rewardAvailable && !data.loyalty.rewardRedeemed) {
            setLoyaltyAvailable(true);
            setUseLoyalty(true);
          } else {
            setLoyaltyAvailable(false);
            setUseLoyalty(false);
          }
        })
        .catch(() => {});
    }
  }, [user, isCartOpen]);

  useEffect(() => {
    if (step === "form" && !coords && !isLocating && !locationError) {
      requestLocation();
    }
  }, [step, coords, isLocating, locationError, requestLocation]);

  // Sector-based / GPS-based delivery charge lookup (₹10 / ₹20 / ₹30 tiers)
  let sectorBaseCharge = SECTOR_CHARGES[form.sector] ?? 20;
  if (distance !== null) {
    sectorBaseCharge = getDeliveryChargeByDistance(distance);
  }

  const isDeliverable = sectorBaseCharge !== -1;
  const perPlateCharge = isDeliverable ? sectorBaseCharge + (form.deliveryType === "Doorstep (+₹10/item)" ? 10 : 0) : 0;
  const deliveryBase = perPlateCharge * (totalItems > 0 ? totalItems : 1);

  let discountRatio = 0;
  let discountMsg = "";
  if (useLoyalty) {
    discountRatio = 1;
    discountMsg = "🎉 4-Day Streak Reward: FREE Delivery + 15% OFF!";
  } else if (totalPrice >= 400) {
    discountRatio = 1;
    discountMsg = "🚀 You unlocked FREE delivery!";
  } else if (totalPrice >= 200) {
    discountRatio = 0.5;
    discountMsg = "🎉 Wow! You get 50% off on delivery!";
  }

  const preAdvanceDelivery = useLoyalty ? 0 : Math.floor(deliveryBase * (1 - discountRatio));
  const advanceCheck = isAdvanceHalfDeliveryEligible(form.scheduledDate, form.scheduledSlot);
  const finalDeliveryCharge =
    advanceCheck.eligible && preAdvanceDelivery > 0
      ? Math.round(preAdvanceDelivery / 2)
      : preAdvanceDelivery;

  if (advanceCheck.eligible && preAdvanceDelivery > 0 && !discountMsg) {
    discountMsg = "⏰ Advance Order (12h+ early): 50% OFF Delivery Charges!";
  }
  
  // Calculate subscription discount dynamically
  const calcSubDiscount = hasSubscription ? Math.floor(totalPrice * 0.1) : 0;
  
  // Calculate loyalty 15% discount
  const calcLoyaltyDiscount = useLoyalty ? Math.round(totalPrice * 0.15) : 0;
  
  const finalTotal = Math.max(0, totalPrice + finalDeliveryCharge - (appliedCoupon?.discount || 0) - calcSubDiscount - calcLoyaltyDiscount);

  const applyCoupon = async () => {
    if (!couponCode) return;
    setValidatingCoupon(true);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponCode, subtotal: totalPrice }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedCoupon({ code: couponCode, discount: data.discount });
        toast.success(data.message || "Coupon applied!");
      } else {
        toast.error(data.reason || "Invalid coupon code");
        setAppliedCoupon(null);
      }
    } catch (e) {
      toast.error("Failed to validate coupon");
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleOrder = async () => {
    if (!user) {
      toast.error("Please login to place an order");
      return;
    }

    if (!coords) {
      toast.error("Location access is mandatory. Please allow your location first.");
      requestLocation();
      return;
    }

    setIsSubmitting(true);
    const idempotencyKey = crypto.randomUUID();

    try {
      const addressDetails = form.deliveryType === "Doorstep (+₹10/item)" && form.floor 
        ? `${form.address}, ${form.floor}` 
        : form.address;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart,
          subtotal: totalPrice,
          deliveryCharge: finalDeliveryCharge,
          discount: appliedCoupon?.discount || 0,
          couponCode: appliedCoupon?.code,
          totalAmount: finalTotal,
          customerName: form.name,
          customerPhone: form.phone,
          sector: form.sector,
          address: addressDetails,
          landmark: form.landmark,
          deliveryType: form.deliveryType,
          deliveryTime: form.time,
          scheduledDate: form.scheduledDate,
          scheduledSlot: form.scheduledSlot,
          advanceHalfDeliveryApplied: advanceCheck.eligible && preAdvanceDelivery > 0,
          paymentMethod: form.payment,
          notes: form.notes,
          useLoyaltyReward: useLoyalty,
          customFields: form.customFields,
          location: { lat: coords.lat, lng: coords.lng },
          idempotencyKey
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to place order");
      }

      if (!data.whatsappSentServer && data.whatsappUrl) {
        window.open(data.whatsappUrl, "_blank", "noopener,noreferrer");
      }

      checkSession().catch(() => {});
      clearCart();
      setIsCartOpen(false);
      setStep("cart");
      
      // Redirect to success page
      router.push(`/orders/${data.orderId}`);
      
    } catch (e: any) {
      toast.error(e.message || "An error occurred while placing order");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isCartOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => { setIsCartOpen(false); setStep("cart"); }}
            className="fixed inset-0 bg-black/50 z-[60] backdrop-blur-sm"
          />

          {/* Drawer */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 260 }}
            className="fixed right-0 top-0 h-full w-full max-w-md bg-white z-[70] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-border bg-primary text-white">
              <div className="flex items-center gap-3">
                <ShoppingBag className="w-6 h-6" />
                <h2 className="font-heading font-bold text-xl">
                  {step === "cart" ? `Your Order (${totalItems})` : "Checkout"}
                </h2>
              </div>
              <button onClick={() => { setIsCartOpen(false); setStep("cart"); }} className="p-2 rounded-full hover:bg-white/20 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {step === "cart" ? (
              <>
                {/* Cart Items */}
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                  {cart.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center py-20">
                      <ShoppingBag className="w-16 h-16 text-muted-foreground/30 mb-4" />
                      <p className="text-muted-foreground font-subheading">Your order is empty</p>
                      <p className="text-sm text-muted-foreground/70">Add items from the menu to get started</p>
                    </div>
                  ) : (
                    cart.map((item) => {
                      const extrasTotal = item.extras?.reduce((sum, ex) => sum + ex.price, 0) || 0;
                      const itemTotal = (item.price + extrasTotal) * item.quantity;
                      return (
                      <div key={item.id} className="flex flex-col gap-2 bg-muted/50 rounded-xl p-4 border border-border/50">
                        <div className="flex items-center gap-4">
                          <div className="flex-1">
                            <p className="font-heading font-bold text-foreground text-sm">{item.title}</p>
                            <p className="text-primary font-bold text-sm">₹{item.price + extrasTotal} each</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button onClick={() => updateQuantity(item.id, item.quantity - 1)} className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center hover:bg-primary hover:text-white transition-colors">
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-bold w-5 text-center text-sm">{item.quantity}</span>
                            <button onClick={() => updateQuantity(item.id, item.quantity + 1)} className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center hover:bg-primary hover:text-white transition-colors">
                              <Plus className="w-3 h-3" />
                            </button>
                            <button onClick={() => removeFromCart(item.id)} className="ml-1 text-red-400 hover:text-red-600 transition-colors">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          <p className="font-bold text-foreground text-sm w-16 text-right">₹{itemTotal}</p>
                        </div>
                        {item.extras && item.extras.length > 0 && (
                          <div className="pl-2 border-l-2 border-primary/20 flex flex-col gap-1 mt-1">
                            {item.extras.map((ex, idx) => (
                              <div key={idx} className="flex justify-between text-xs text-muted-foreground">
                                <span>+ {ex.name}</span>
                                {ex.price > 0 && <span>₹{ex.price * item.quantity}</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )})
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="px-6 py-5 border-t border-border bg-muted/30">
                    <div className="flex justify-between items-center mb-4">
                      <span className="font-subheading text-muted-foreground">Total ({totalItems} items)</span>
                      <span className="text-2xl font-heading font-black text-primary">₹{totalPrice}</span>
                    </div>
                    {discountMsg ? (
                      <p className="text-xs text-[#25D366] font-bold mb-4">{discountMsg}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground mb-4">+ Delivery charge calculates at checkout</p>
                    )}

                    {/* Delivery Timing Indicator */}
                    {!timingState.isAnyOrderingOpen ? (
                      <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 mb-4 text-xs flex items-start gap-2">
                        <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">Same-Day Closed • Schedule for Tomorrow!</p>
                          <p className="text-[11px] text-amber-800 mt-0.5">Order 12+ hrs early for Tomorrow&apos;s Lunch/Dinner &amp; get <strong>50% OFF delivery</strong>!</p>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-primary/5 border border-primary/20 text-foreground rounded-xl p-3 mb-4 text-xs flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-bold text-xs">
                            {timingState.lunch.isAvailable ? "☀️ Lunch Open" : "🌙 Dinner Open"}
                          </span>
                        </div>
                        <span className="text-primary font-bold text-[11px] text-right">
                          {timingState.lunch.isAvailable ? timingState.lunch.expectedDelivery : timingState.dinner.expectedDelivery}
                        </span>
                      </div>
                    )}
                    
                    {!user ? (
                      <div className="space-y-3">
                        <p className="text-sm font-bold text-red-500 bg-red-50 p-2 rounded text-center border border-red-100">Please login or create an account to place your order.</p>
                        <div className="flex gap-2">
                          <button onClick={() => { setIsCartOpen(false); router.push("/login"); }} className="flex-1 bg-primary text-white font-bold py-3 rounded-xl shadow hover:bg-primary/90">Login</button>
                          <button onClick={() => { setIsCartOpen(false); router.push("/login?signup=1"); }} className="flex-1 bg-white border-2 border-primary text-primary font-bold py-3 rounded-xl hover:bg-primary/5">Create Account</button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setStep("form")}
                        disabled={totalPrice < 79}
                        className={`w-full font-bold py-4 rounded-xl text-lg transition-all ${
                          totalPrice < 79
                            ? "bg-muted text-muted-foreground cursor-not-allowed border border-border" 
                            : "bg-primary text-white shadow-lg hover:bg-primary/90 active:scale-95"
                        }`}
                      >
                        {totalPrice < 79 
                          ? "Minimum Order: ₹79" 
                          : !timingState.isAnyOrderingOpen
                            ? "Schedule Advance Order →"
                            : "Proceed to Checkout →"}
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                {/* Order Form */}
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                  {/* Order Summary Card */}
                  <div className="bg-primary/5 rounded-xl border border-primary/20 overflow-hidden">
                    <div className="px-4 pt-4 pb-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-primary mb-2">Order Summary</p>
                      {cart.map((item) => {
                        const extrasTotal = item.extras?.reduce((sum, ex) => sum + ex.price, 0) || 0;
                        const itemTotal = (item.price + extrasTotal) * item.quantity;
                        return (
                          <div key={item.id} className="flex flex-col py-1 border-b border-primary/5 last:border-0">
                            <div className="flex justify-between text-sm text-foreground/80">
                              <span>{item.quantity}x {item.title}</span>
                              <span className="font-bold">₹{itemTotal}</span>
                            </div>
                            {item.extras && item.extras.length > 0 && (
                              <div className="pl-4 text-xs text-muted-foreground flex flex-col gap-0.5 mt-0.5">
                                {item.extras.filter(ex => ex.price > 0).map((ex, idx) => (
                                  <div key={idx} className="flex justify-between">
                                    <span>+ {ex.name}</span>
                                    <span>₹{ex.price * item.quantity}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mx-4 border-t border-primary/10 py-2 flex justify-between text-sm text-foreground/70">
                      <span>Delivery Charge</span>
                      <motion.span
                        key={finalDeliveryCharge}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="font-bold"
                      >
                        {(discountRatio > 0 || advanceCheck.eligible) && preAdvanceDelivery !== deliveryBase && (
                          <span className="line-through text-muted-foreground mr-1 text-xs">₹{deliveryBase}</span>
                        )}
                        {advanceCheck.eligible && finalDeliveryCharge > 0 && finalDeliveryCharge < preAdvanceDelivery && (
                          <span className="line-through text-muted-foreground mr-1 text-xs">₹{preAdvanceDelivery}</span>
                        )}
                        ₹{finalDeliveryCharge}
                      </motion.span>
                    </div>

                    {advanceCheck.eligible && (
                      <div className="mx-4 mb-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between">
                        <span>⏰ 12h+ Advance Order Bonus</span>
                        <span>50% OFF Delivery!</span>
                      </div>
                    )}

                    {/* Subscription Discount */}
                    {hasSubscription && (
                      <div className="mx-4 border-t border-primary/10 py-2 flex justify-between text-sm font-bold text-[#647545]">
                        <span className="flex items-center gap-1"><CheckCircle className="w-3 h-3" /> Sub. Discount (10%)</span>
                        <span>-₹{calcSubDiscount}</span>
                      </div>
                    )}

                    {/* Loyalty 5th Meal Reward */}
                    {loyaltyAvailable && (
                      <div className="mx-4 border-t border-primary/10 py-2.5">
                        <label className="flex items-center justify-between cursor-pointer p-2 rounded-lg bg-amber-50 border border-amber-200">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={useLoyalty}
                              onChange={(e) => setUseLoyalty(e.target.checked)}
                              className="w-4 h-4 rounded text-primary focus:ring-primary"
                            />
                            <span className="text-xs font-bold text-amber-900">
                              🎉 4-Day Streak Reward (15% OFF + Free Delivery)
                            </span>
                          </div>
                          {useLoyalty && (
                            <span className="text-xs font-black text-amber-900">-₹{calcLoyaltyDiscount}</span>
                          )}
                        </label>
                      </div>
                    )}

                    {/* Coupon Input Area */}
                    <div className="mx-4 border-t border-primary/10 py-3">
                      {appliedCoupon ? (
                        <div className="flex justify-between items-center bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                          <span className="text-sm font-bold text-green-700 flex items-center gap-2">
                            <CheckCircle className="w-4 h-4" /> {appliedCoupon.code} applied!
                          </span>
                          <button onClick={() => setAppliedCoupon(null)} className="text-xs text-red-500 font-bold hover:underline">Remove</button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Have a coupon?"
                            value={couponCode}
                            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                            className="flex-1 border border-border rounded-lg px-3 py-1.5 text-sm uppercase focus:border-primary focus:outline-none bg-white"
                            disabled={validatingCoupon}
                          />
                          <button
                            onClick={applyCoupon}
                            disabled={!couponCode || validatingCoupon}
                            className="bg-primary/10 text-primary font-bold px-4 py-1.5 rounded-lg text-sm disabled:opacity-50 hover:bg-primary hover:text-white transition-colors"
                          >
                            Apply
                          </button>
                        </div>
                      )}
                    </div>

                    {appliedCoupon && (
                      <div className="mx-4 border-t border-primary/10 py-2 flex justify-between text-sm font-bold text-green-600">
                        <span>Discount ({appliedCoupon.code})</span>
                        <span>-₹{appliedCoupon.discount}</span>
                      </div>
                    )}

                    <div className="mx-4 border-t border-primary/20 py-2 flex justify-between text-sm font-bold text-primary">
                      <span>Total to Pay</span>
                      <motion.span
                        key={finalTotal}
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                      >
                        ₹{finalTotal}
                      </motion.span>
                    </div>
                    {discountMsg && (
                      <div className="bg-[#25D366]/10 text-[#25D366] px-4 py-2 text-xs font-bold text-center border-t border-[#25D366]/20">
                        {discountMsg}
                      </div>
                    )}
                  </div>

                  {/* Swiggy/Zomato Saved Address Bar */}
                  {user && Array.isArray(user.savedAddresses) && user.savedAddresses.length > 0 && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                          <BookmarkCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Saved Delivery Addresses</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingAddress(!editingAddress)}
                          className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                        >
                          <Edit2 className="w-3 h-3" /> {editingAddress ? "Use Saved Card" : "Edit Details"}
                        </button>
                      </div>
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {user.savedAddresses.map((addr: any) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => applySavedAddress(addr)}
                            className={`px-2.5 py-1.5 rounded-lg text-left text-[11px] border shrink-0 transition-all ${
                              selectedAddressId === addr.id
                                ? "bg-white border-emerald-600 text-emerald-950 font-bold shadow-xs"
                                : "bg-white/70 border-border text-muted-foreground hover:bg-white"
                            }`}
                          >
                            <span className="block font-bold">{addr.label || "Saved"} • Sec {addr.sector}</span>
                            <span className="block text-[10px] truncate max-w-[140px]">{addr.address}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Collapsed Saved Contact/Address Summary OR Full Form */}
                  {form.address && form.phone && form.name && !editingAddress && Array.isArray(user?.savedAddresses) && user.savedAddresses.length > 0 ? (
                    <div className="bg-white border border-border rounded-xl p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">{form.name} • {form.phone}</span>
                        <button
                          type="button"
                          onClick={() => setEditingAddress(true)}
                          className="text-primary font-bold hover:underline text-[11px]"
                        >
                          Change
                        </button>
                      </div>
                      <p className="text-muted-foreground">
                        {form.address}{form.floor ? `, ${form.floor}` : ""}, Sector {form.sector} ({form.deliveryType})
                      </p>
                      {form.landmark && <p className="text-[11px] text-muted-foreground">Landmark: {form.landmark}</p>}
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        {[
                          { label: "Your Name *", key: "name", type: "text", placeholder: "e.g. Rahul" },
                          { label: "Phone *", key: "phone", type: "tel", placeholder: "e.g. 9876543210" },
                        ].map(({ label, key, type, placeholder }) => (
                          <div key={key}>
                            <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">{label}</label>
                            <input
                              type={type}
                              placeholder={placeholder}
                              value={form[key as keyof typeof form] as string}
                              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                              className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary transition-colors font-subheading bg-white"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        {/* Sector Dropdown */}
                        <div>
                          <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">Sector (5 km Radius) *</label>
                          <div className="relative">
                            <select
                              value={form.sector}
                              onChange={(e) => { setSectorManuallyPicked(true); setForm({ ...form, sector: e.target.value }); }}
                              className="w-full appearance-none border border-border rounded-lg pl-3 pr-8 py-2 text-sm focus:outline-none focus:border-primary font-subheading bg-white transition-colors"
                            >
                              {SECTOR_OPTIONS.map(s => (
                                <option key={s.value} value={s.value}>
                                  {s.label} — ₹{s.charge}/item
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          </div>
                        </div>
                        {/* Deliver To */}
                        <div>
                          <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">Deliver To</label>
                          <div className="relative">
                            <select
                              value={form.deliveryType}
                              onChange={(e) => setForm({ ...form, deliveryType: e.target.value })}
                              className="w-full appearance-none border border-border rounded-lg pl-3 pr-8 py-2 text-sm focus:outline-none focus:border-primary font-subheading bg-white transition-colors"
                            >
                              <option value="Office Gate">Office Gate</option>
                              <option value="Main Gate of House">Main Gate of House</option>
                              <option value="Doorstep (+₹10/item)">Doorstep (+₹10/item)</option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Mandatory Live GPS Location Verification */}
                  <div className={`rounded-xl p-3 border text-xs ${
                    coords
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-amber-50 border-amber-300 text-amber-950"
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Navigation className={`w-4 h-4 shrink-0 ${coords ? "text-emerald-600" : "text-amber-700"}`} />
                        <div>
                          <p className="font-bold">
                            {coords
                              ? `Exact Location Captured (${distance} km from Kitchen)`
                              : isLocating
                                ? "Fetching your exact GPS location..."
                                : "Exact GPS Location Required *"}
                          </p>
                          {locationError ? (
                            <p className="text-[11px] text-red-600 font-semibold mt-0.5">{locationError}</p>
                          ) : coords ? (
                            <p className="text-[11px] text-emerald-700 mt-0.5">
                              Delivery charge calculated accurately from your live pin.
                            </p>
                          ) : (
                            <p className="text-[11px] text-amber-800 mt-0.5">
                              Please allow browser location permission to enable order placement.
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={requestLocation}
                        disabled={isLocating}
                        className={`px-3 py-1.5 rounded-lg font-bold text-[11px] shrink-0 flex items-center gap-1 transition-colors ${
                          coords
                            ? "bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                            : "bg-primary text-white hover:bg-primary/90"
                        }`}
                      >
                        <RefreshCw className={`w-3 h-3 ${isLocating ? "animate-spin" : ""}`} />
                        {coords ? "Refresh" : "Allow Location"}
                      </button>
                    </div>
                  </div>

                  {/* Building & Landmark fields (hidden if collapsed saved address card is active) */}
                  {(editingAddress || !form.address || !form.phone || !form.name || !user?.savedAddresses?.length) && (
                    <>
                      <AnimatePresence>
                        {form.deliveryType === "Doorstep (+₹10/item)" && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                          >
                            <div className="pt-1">
                              <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 text-primary" /> Floor &amp; Tower / Flat No. *
                              </label>
                              <input
                                type="text"
                                placeholder="E.g., 3rd Floor, Flat 302"
                                value={form.floor}
                                onChange={(e) => setForm({ ...form, floor: e.target.value })}
                                className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary transition-colors font-subheading bg-white"
                              />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div>
                        <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">Building / Society Name *</label>
                        <input
                          type="text"
                          placeholder="e.g. ATS Village"
                          value={form.address}
                          onChange={(e) => setForm({ ...form, address: e.target.value })}
                          className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary transition-colors font-subheading bg-white"
                        />
                      </div>
                      
                      <div>
                        <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">Landmark</label>
                        <input
                          type="text"
                          placeholder="Near school, park, etc."
                          value={form.landmark}
                          onChange={(e) => setForm({ ...form, landmark: e.target.value })}
                          className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary transition-colors font-subheading bg-white"
                        />
                      </div>
                    </>
                  )}

                  {/* Delivery Date & Slot Picker (supports Advance 12h+ Half Delivery Charge) */}
                  <div className="space-y-2 bg-gray-50 p-3 rounded-xl border border-border">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-primary" /> Delivery Schedule *
                      </label>
                      <span className="text-[10px] text-muted-foreground font-subheading">Now: {timingState.currentIstTime}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={form.scheduledDate}
                        onChange={(e) => {
                          const newDate = e.target.value;
                          const isToday = newDate === upcomingDates[0]?.date;
                          const slotLabel = form.scheduledSlot === "lunch"
                            ? (isToday ? timingState.lunch.orderValue : `Lunch (12:30 PM – 2:00 PM) • ${newDate}`)
                            : (isToday ? timingState.dinner.orderValue : `Dinner (8:00 PM – 9:30 PM) • ${newDate}`);
                          setForm({ ...form, scheduledDate: newDate, time: slotLabel });
                        }}
                        className="w-full border border-border rounded-lg px-2.5 py-2 text-xs font-bold bg-white"
                      >
                        {upcomingDates.map(d => (
                          <option key={d.date} value={d.date}>{d.label}</option>
                        ))}
                      </select>

                      <select
                        value={form.scheduledSlot}
                        onChange={(e) => {
                          const newSlot = e.target.value as "lunch" | "dinner";
                          const isToday = form.scheduledDate === upcomingDates[0]?.date;
                          const slotLabel = newSlot === "lunch"
                            ? (isToday ? timingState.lunch.orderValue : `Lunch (12:30 PM – 2:00 PM) • ${form.scheduledDate}`)
                            : (isToday ? timingState.dinner.orderValue : `Dinner (8:00 PM – 9:30 PM) • ${form.scheduledDate}`);
                          setForm({ ...form, scheduledSlot: newSlot, time: slotLabel });
                        }}
                        className="w-full border border-border rounded-lg px-2.5 py-2 text-xs font-bold bg-white"
                      >
                        <option
                          value="lunch"
                          disabled={form.scheduledDate === upcomingDates[0]?.date && !timingState.lunch.isAvailable}
                        >
                          ☀️ Lunch ({form.scheduledDate === upcomingDates[0]?.date && !timingState.lunch.isAvailable ? "Closed" : "12:30–2 PM"})
                        </option>
                        <option
                          value="dinner"
                          disabled={form.scheduledDate === upcomingDates[0]?.date && !timingState.dinner.isAvailable}
                        >
                          🌙 Dinner ({form.scheduledDate === upcomingDates[0]?.date && !timingState.dinner.isAvailable ? "Closed" : "8–9:30 PM"})
                        </option>
                      </select>
                    </div>

                    {(() => {
                      const validation = validateScheduledOrderDelivery(form.time, form.scheduledDate, form.scheduledSlot);
                      if (!validation.valid) {
                        return (
                          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-2 text-[11px] flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span className="font-bold">{validation.reason} Select Tomorrow for 50% OFF delivery!</span>
                          </div>
                        );
                      }
                      if (advanceCheck.eligible) {
                        return (
                          <div className="text-[11px] text-emerald-900 font-bold bg-emerald-100 px-2.5 py-1.5 rounded-lg border border-emerald-300 flex items-center gap-1.5">
                            <span>⏰ Ordered {advanceCheck.hoursInAdvance}h in advance — 50% OFF Delivery Charge applied!</span>
                          </div>
                        );
                      }
                      return (
                        <div className="text-[11px] text-emerald-800 font-bold bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                          ⚡ Expected: {form.scheduledDate === upcomingDates[0]?.date
                            ? (form.scheduledSlot === "lunch" ? timingState.lunch.expectedDelivery : timingState.dinner.expectedDelivery)
                            : `${form.scheduledSlot === "lunch" ? "12:30 PM – 2:00 PM" : "8:00 PM – 9:30 PM"} on ${form.scheduledDate}`}
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">Payment Mode</label>
                    <div className="relative">
                      <select
                        value={form.payment}
                        onChange={(e) => setForm({ ...form, payment: e.target.value })}
                        className="w-full border border-border rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-primary font-subheading bg-white appearance-none"
                      >
                        <option>Cash on Delivery</option>
                        <option>Online Payment (UPI)</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>

                  <AnimatePresence>
                    {form.payment === "Online Payment (UPI)" && (
                      <motion.div
                        key="qr-section"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="bg-primary/5 p-4 border border-primary/20 rounded-xl text-center space-y-4 shadow-sm mb-4 mt-2">
                          <p className="text-sm font-bold text-foreground">Scan to Pay: <span className="text-primary text-lg">₹{finalTotal}</span></p>
                          <div className="bg-white p-3 inline-block rounded-xl shadow-sm border border-border">
                            <QRCode
                              value={`upi://pay?pa=${siteData.settings?.upiId || 'anmol.srivastava01@kotak'}&pn=ANMOL%20RANJAN%20SRIVASTAVA&am=${finalTotal}&cu=INR`}
                              size={150}
                            />
                          </div>
                          
                          <div className="pt-2">
                            <p className="text-xs text-muted-foreground font-subheading mb-2">Or tap to pay via app (Mobile only):</p>
                            <div className="flex flex-wrap justify-center gap-2 mb-2">
                              <a href={`gpay://upi/pay?pa=${siteData.settings?.upiId || 'anmol.srivastava01@kotak'}&pn=ANMOL%20RANJAN%20SRIVASTAVA&am=${finalTotal}&cu=INR`} className="px-3 py-1.5 bg-white hover:bg-gray-50 border border-border rounded-lg text-xs font-bold text-gray-700 shadow-sm transition-colors">
                                GPay
                              </a>
                              <a href={`phonepe://pay?pa=${siteData.settings?.upiId || 'anmol.srivastava01@kotak'}&pn=ANMOL%20RANJAN%20SRIVASTAVA&am=${finalTotal}&cu=INR`} className="px-3 py-1.5 bg-white hover:bg-gray-50 border border-border rounded-lg text-xs font-bold text-gray-700 shadow-sm transition-colors">
                                PhonePe
                              </a>
                              <a href={`paytmmp://pay?pa=${siteData.settings?.upiId || 'anmol.srivastava01@kotak'}&pn=ANMOL%20RANJAN%20SRIVASTAVA&am=${finalTotal}&cu=INR`} className="px-3 py-1.5 bg-white hover:bg-gray-50 border border-border rounded-lg text-xs font-bold text-gray-700 shadow-sm transition-colors">
                                Paytm
                              </a>
                            </div>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground font-subheading mb-2">After payment, enter your Transaction ID (UTR):</p>
                            <input
                              type="text"
                              placeholder="Enter 12-digit UTR No."
                              value={form.customFields["UTR Number"] || ""}
                              onChange={(e) => setForm({ ...form, customFields: { ...form.customFields, ["UTR Number"]: e.target.value } })}
                              className="w-full border border-primary/30 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary transition-colors font-subheading text-center bg-white"
                            />
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div>
                    <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">Special Notes</label>
                    <textarea
                      placeholder="Any special instructions..."
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      className="w-full border border-border rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-primary font-subheading resize-none bg-white"
                    />
                  </div>

                  {/* Custom Admin Fields */}
                  {siteData.orderForm?.fields?.filter((f: any) => !['name', 'phone', 'address', 'instructions', 'mealType'].includes(f.id)).map((field: any) => (
                    <div key={field.id}>
                      <label className="text-xs font-bold text-foreground uppercase tracking-wide mb-1 block">{field.label} {field.required && '*'}</label>
                      {field.type === 'textarea' ? (
                        <textarea
                          placeholder={field.placeholder}
                          value={form.customFields[field.label] || ""}
                          onChange={(e) => setForm({ ...form, customFields: { ...form.customFields, [field.label]: e.target.value } })}
                          className="w-full border border-border rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-primary font-subheading resize-none bg-white"
                        />
                      ) : field.type === 'select' ? (
                        <select
                          value={form.customFields[field.label] || ""}
                          onChange={(e) => setForm({ ...form, customFields: { ...form.customFields, [field.label]: e.target.value } })}
                          className="w-full border border-border rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-primary font-subheading bg-white"
                        >
                          <option value="">Select option</option>
                          {field.options?.map((opt: string) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type}
                          placeholder={field.placeholder}
                          value={form.customFields[field.label] || ""}
                          onChange={(e) => setForm({ ...form, customFields: { ...form.customFields, [field.label]: e.target.value } })}
                          className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary font-subheading bg-white"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="px-6 py-5 border-t border-border space-y-3 bg-white">
                  {!isDeliverable && (
                    <div className="bg-red-50 text-red-600 px-4 py-3 rounded-lg text-sm font-bold border border-red-200">
                      Sorry, delivery is not available for locations beyond 10 km.
                    </div>
                  )}
                  {(() => {
                    const validation = validateScheduledOrderDelivery(form.time, form.scheduledDate, form.scheduledSlot);
                    const isTimeAllowed = validation.valid;

                    return (
                      <button
                        onClick={handleOrder}
                        disabled={!form.name || !form.phone || !form.address || !coords || !isDeliverable || isSubmitting || !isTimeAllowed}
                        className="w-full bg-primary text-white font-bold py-4 rounded-xl text-lg shadow-lg hover:bg-primary/90 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isSubmitting ? (
                          <span className="flex items-center gap-2">Processing...</span>
                        ) : !coords ? (
                          <span className="flex items-center gap-2 text-base">
                            <Navigation className="w-5 h-5" />
                            Allow Location to Order
                          </span>
                        ) : !isTimeAllowed ? (
                          <span className="flex items-center gap-2 text-base">
                            <AlertTriangle className="w-5 h-5" />
                            Selected Slot Closed (Pick Tomorrow)
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <ShoppingBag className="w-5 h-5" />
                            Place Order (₹{finalTotal})
                          </span>
                        )}
                      </button>
                    );
                  })()}
                  <button onClick={() => setStep("cart")} className="w-full text-sm text-muted-foreground hover:text-primary transition-colors" disabled={isSubmitting}>
                    ← Back to Cart
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
