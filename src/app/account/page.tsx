"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { SECTOR_OPTIONS, getDistanceKm, KITCHEN_ORIGIN, suggestNearestSector } from "@/lib/delivery-locations";
import { LogOut, ShoppingBag, CreditCard, ChevronRight, User, Bell, MapPin, Navigation, Edit2, Plus, Trash2, CheckCircle, Loader2 } from "lucide-react";
import toast from "react-hot-toast";

export default function AccountPage() {
  const { user, isLoading, logout, checkSession } = useAuth();
  const router = useRouter();
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  // Saved Profile & Swiggy/Zomato-style Address Manager
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [locating, setLocating] = useState(false);
  const [profileForm, setProfileForm] = useState({
    id: "",
    label: "Home",
    name: "",
    phone: "",
    address: "",
    floor: "",
    sector: "106",
    landmark: "",
    deliveryType: "Office Gate",
    lat: undefined as number | undefined,
    lng: undefined as number | undefined,
  });

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user) {
      setProfileForm(f => ({
        ...f,
        name: user.name || "",
        phone: user.phone || "",
        address: user.address || "",
        sector: user.sector || "106",
        landmark: user.landmark || "",
        deliveryType: user.deliveryType || "Office Gate",
        lat: user.location?.lat,
        lng: user.location?.lng,
      }));
      fetch("/api/notifications")
        .then(res => res.json())
        .then(data => {
          if (data.notifications) {
            setUnreadNotifs(data.notifications.filter((n: any) => !n.read).length);
          }
        })
        .catch(() => {});
    }
  }, [user]);

  const handleDetectGPS = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("GPS not supported in this browser");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const nearest = suggestNearestSector(lat, lng);
        const dist = getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, lat, lng);
        setProfileForm(f => ({ ...f, lat, lng, sector: nearest.value }));
        setLocating(false);
        toast.success(`Location pinned (${dist} km • Suggested ${nearest.label})`);
      },
      () => {
        setLocating(false);
        toast.error("Could not access GPS. Please allow browser location.");
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleSaveProfileAndAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.address.trim()) {
      toast.error("Please enter your delivery address.");
      return;
    }
    setSavingProfile(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileForm.name,
          phone: profileForm.phone,
          upsertAddress: {
            id: profileForm.id || undefined,
            label: profileForm.label,
            name: profileForm.name,
            phone: profileForm.phone,
            address: profileForm.address,
            floor: profileForm.floor,
            sector: profileForm.sector,
            landmark: profileForm.landmark,
            deliveryType: profileForm.deliveryType,
            lat: profileForm.lat,
            lng: profileForm.lng,
            isDefault: true,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save");
      await checkSession();
      toast.success("Saved! Next checkout will auto-fill these details.");
      setEditingProfile(false);
    } catch (err: any) {
      toast.error(err.message || "Error saving address");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSetDefaultAddr = async (addressId: string) => {
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultAddressId: addressId }),
      });
      if (res.ok) {
        await checkSession();
        toast.success("Default delivery address updated!");
      }
    } catch {}
  };

  const handleDeleteAddr = async (deleteAddressId: string) => {
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleteAddressId }),
      });
      if (res.ok) {
        await checkSession();
        toast.success("Address removed.");
      }
    } catch {}
  };

  if (isLoading || !user) return <div className="min-h-screen" />;

  return (
    <div className="min-h-screen bg-background py-16 px-4">
      <div className="max-w-2xl mx-auto space-y-8 mt-10">
        
        {/* Header */}
        <div className="bg-white rounded-3xl p-8 border border-border shadow-sm flex items-center gap-6">
          <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center shrink-0 relative">
            <span className="text-3xl font-heading font-bold text-primary">
              {user.name.charAt(0).toUpperCase()}
            </span>
          </div>
          <div>
            <h1 className="text-2xl font-heading font-bold text-foreground">{user.name}</h1>
            <p className="text-muted-foreground font-subheading text-sm">{user.email}</p>
            {user.phone && <p className="text-muted-foreground font-subheading text-sm mt-1">{user.phone}</p>}
          </div>
        </div>

        {/* Saved Delivery Address (Swiggy/Zomato Style) */}
        <div className="bg-white rounded-3xl p-6 border border-border shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-heading font-bold text-lg text-foreground flex items-center gap-2">
                <MapPin className="w-5 h-5 text-primary" /> Saved Delivery Addresses
              </h2>
              <p className="text-xs text-muted-foreground font-subheading">
                Save your address once — checkout &amp; subscriptions auto-fill automatically!
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setProfileForm({
                  id: "",
                  label: "Home",
                  name: user.name || "",
                  phone: user.phone || "",
                  address: user.address || "",
                  floor: "",
                  sector: user.sector || "106",
                  landmark: user.landmark || "",
                  deliveryType: user.deliveryType || "Office Gate",
                  lat: user.location?.lat,
                  lng: user.location?.lng,
                });
                setEditingProfile(!editingProfile);
              }}
              className="px-3 py-1.5 rounded-xl bg-primary/10 text-primary text-xs font-bold hover:bg-primary hover:text-white transition-colors flex items-center gap-1"
            >
              {editingProfile ? "Close" : <><Plus className="w-3.5 h-3.5" /> Add / Edit</>}
            </button>
          </div>

          {Array.isArray(user.savedAddresses) && user.savedAddresses.length > 0 && !editingProfile && (
            <div className="space-y-2.5">
              {user.savedAddresses.map((addr: any) => (
                <div
                  key={addr.id}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    addr.isDefault || addr.id === user.defaultAddressId
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-gray-50 border-border"
                  }`}
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-foreground">{addr.label || "Saved"}</span>
                      {(addr.isDefault || addr.id === user.defaultAddressId) && (
                        <span className="bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Default
                        </span>
                      )}
                    </div>
                    <p className="text-foreground/80 font-medium">{addr.address}, Sector {addr.sector}</p>
                    <p className="text-muted-foreground">
                      {addr.name} • {addr.phone} {addr.landmark ? `• Near ${addr.landmark}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!(addr.isDefault || addr.id === user.defaultAddressId) && (
                      <button
                        type="button"
                        onClick={() => handleSetDefaultAddr(addr.id)}
                        className="px-2.5 py-1 bg-white border border-border rounded-lg text-[11px] font-bold hover:bg-gray-100"
                      >
                        Set Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileForm({
                          id: addr.id,
                          label: addr.label || "Home",
                          name: addr.name || user.name || "",
                          phone: addr.phone || user.phone || "",
                          address: addr.address || "",
                          floor: addr.floor || "",
                          sector: addr.sector || "106",
                          landmark: addr.landmark || "",
                          deliveryType: addr.deliveryType || "Office Gate",
                          lat: addr.lat,
                          lng: addr.lng,
                        });
                        setEditingProfile(true);
                      }}
                      className="p-1.5 bg-white border border-border rounded-lg hover:bg-gray-100"
                      title="Edit Address"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-primary" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddr(addr.id)}
                      className="p-1.5 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                      title="Delete Address"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editingProfile && (
            <form onSubmit={handleSaveProfileAndAddress} className="space-y-3 bg-gray-50 p-4 rounded-2xl border border-border">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={profileForm.label}
                  onChange={e => setProfileForm({ ...profileForm, label: e.target.value })}
                  className="border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white"
                >
                  <option value="Home">🏠 Home</option>
                  <option value="Office">🏢 Office</option>
                  <option value="Other">📍 Other</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={profileForm.name}
                  onChange={e => setProfileForm({ ...profileForm, name: e.target.value })}
                  className="border border-border rounded-xl px-3 py-2 text-xs bg-white"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone Number"
                  value={profileForm.phone}
                  onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })}
                  className="border border-border rounded-xl px-3 py-2 text-xs bg-white"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  value={profileForm.sector}
                  onChange={e => setProfileForm({ ...profileForm, sector: e.target.value })}
                  className="border border-border rounded-xl px-3 py-2 text-xs font-bold bg-white flex-1"
                >
                  {SECTOR_OPTIONS.map(s => (
                    <option key={s.value} value={s.value}>{s.label} — ₹{s.charge}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleDetectGPS}
                  disabled={locating}
                  className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-emerald-700"
                >
                  {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                  {profileForm.lat ? "Update GPS Pin" : "Use Current Location"}
                </button>
              </div>

              <input
                type="text"
                required
                placeholder="House / Flat / Society / Office Address"
                value={profileForm.address}
                onChange={e => setProfileForm({ ...profileForm, address: e.target.value })}
                className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Landmark (optional)"
                  value={profileForm.landmark}
                  onChange={e => setProfileForm({ ...profileForm, landmark: e.target.value })}
                  className="border border-border rounded-xl px-3 py-2 text-xs bg-white"
                />
                <select
                  value={profileForm.deliveryType}
                  onChange={e => setProfileForm({ ...profileForm, deliveryType: e.target.value })}
                  className="border border-border rounded-xl px-3 py-2 text-xs bg-white"
                >
                  <option value="Office Gate">Office Gate</option>
                  <option value="Main Gate of House">Main Gate of House</option>
                  <option value="Doorstep (+₹10/item)">Doorstep (+₹10/item)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-bold bg-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 disabled:opacity-50"
                >
                  {savingProfile ? "Saving..." : "Save Address"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Links */}
        <div className="bg-white rounded-3xl border border-border shadow-sm overflow-hidden divide-y divide-border">
          <Link href="/dashboard" className="flex items-center justify-between p-6 hover:bg-gray-50 transition-colors group bg-primary/5">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-heading font-bold text-foreground">Customer Dashboard</h2>
                  <span className="px-2 py-0.5 bg-primary text-white text-[10px] font-extrabold rounded-full">VIP</span>
                </div>
                <p className="text-xs text-muted-foreground font-subheading">Today&apos;s meal, skip meal, live balance &amp; validity</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-primary" />
          </Link>

          <Link href="/account/notifications" className="flex items-center justify-between p-6 hover:bg-gray-50 transition-colors group">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 group-hover:scale-110 transition-transform relative">
                <Bell className="w-5 h-5" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-[10px] text-white flex items-center justify-center font-bold">
                    {unreadNotifs}
                  </span>
                )}
              </div>
              <div>
                <h2 className="font-heading font-bold text-foreground">Notifications</h2>
                <p className="text-xs text-muted-foreground font-subheading">View updates and alerts</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted-foreground" />
          </Link>

          <Link href="/account/orders" className="flex items-center justify-between p-6 hover:bg-gray-50 transition-colors group">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-heading font-bold text-foreground">My Orders</h2>
                <p className="text-xs text-muted-foreground font-subheading">View order history and status</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted-foreground" />
          </Link>

          <Link href="/account/subscription" className="flex items-center justify-between p-6 hover:bg-gray-50 transition-colors group">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-[#647545]/10 rounded-full flex items-center justify-center text-[#647545] group-hover:scale-110 transition-transform">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-heading font-bold text-foreground">My Subscription</h2>
                <p className="text-xs text-muted-foreground font-subheading">Manage your meal plan</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted-foreground" />
          </Link>

          {user.role === 'admin' && (
            <Link href="/admin" className="flex items-center justify-between p-6 hover:bg-gray-50 transition-colors group">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center text-gray-700 group-hover:scale-110 transition-transform">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-heading font-bold text-foreground">Admin Panel</h2>
                  <p className="text-xs text-muted-foreground font-subheading">Manage website settings</p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-muted-foreground" />
            </Link>
          )}
        </div>

        {/* Logout */}
        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 py-4 bg-white rounded-2xl border border-border text-red-500 font-bold font-subheading hover:bg-red-50 transition-colors shadow-sm"
        >
          <LogOut className="w-5 h-5" /> Log Out
        </button>

      </div>
    </div>
  );
}
