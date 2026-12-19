"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { Loader2, CheckCircle, ArrowRight, MessageCircle, RefreshCw } from "lucide-react";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS, type OrderStatus } from "@/lib/types";

export default function OrderSuccessPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const routeParams = useParams();
  const id = typeof routeParams?.id === "string" ? routeParams.id : Array.isArray(routeParams?.id) ? routeParams.id[0] : "";
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrder = useCallback(() => {
    if (!id) return;
    fetch(`/api/orders/${id}`, { cache: "no-store" })
      .then(res => res.json())
      .then(data => {
        if (data.order) setOrder(data.order);
      })
      .catch(err => console.error("Error fetching order:", err))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    fetchOrder();
    const interval = setInterval(fetchOrder, 10000);
    return () => clearInterval(interval);
  }, [id, fetchOrder]);

  if (loading) {
    return (
      <div className="min-h-screen flex justify-center py-32">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const orderStatus = (order?.status || "pending") as OrderStatus;

  return (
    <div className="min-h-screen bg-background py-16 px-4 flex flex-col items-center justify-center">
      <div className="max-w-md w-full bg-white rounded-3xl p-8 text-center shadow-xl border border-border">
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-green-600" />
        </div>
        <h1 className="text-3xl font-heading font-black text-foreground mb-2">Order Received!</h1>
        <p className="text-muted-foreground font-subheading mb-6">
          Thank you for choosing Mummy Food Hub. Your order is synced with our kitchen dashboard.
        </p>

        {order?.orderNumber && (
          <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 mb-6 space-y-2">
            <p className="text-xs font-bold text-primary uppercase tracking-wider">Your Order Number</p>
            <p className="text-2xl font-black text-foreground font-heading">{order.orderNumber}</p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${ORDER_STATUS_COLORS[orderStatus] || "bg-gray-100 text-gray-800"}`}>
                {ORDER_STATUS_LABELS[orderStatus] || orderStatus}
              </span>
              <button onClick={fetchOrder} className="p-1.5 rounded-full hover:bg-primary/10 text-primary" title="Refresh status">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="space-y-3">
          {order?.whatsappUrl && (
            <a
              href={order.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-[#25D366] text-white font-bold py-3.5 rounded-xl shadow-md hover:bg-[#20b858] transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" /> Send Order on Owner WhatsApp
            </a>
          )}
          <Link 
            href={`/account/orders/${id}`}
            className="w-full bg-primary text-white font-bold py-4 rounded-xl shadow-lg hover:bg-primary/90 transition-all flex items-center justify-center gap-2 group"
          >
            Track Live Order Status <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </Link>
          <Link 
            href="/menu"
            className="w-full bg-white border border-border text-foreground font-bold py-4 rounded-xl hover:bg-gray-50 transition-all flex items-center justify-center gap-2"
          >
             Return to Menu
          </Link>
        </div>
      </div>
    </div>
  );
}
