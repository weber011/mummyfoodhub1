import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADII } from '../theme/theme';
import { AdminOrderStatus, STATUS_META } from '../types/order';
import { formatISTDateTime } from '../utils/formatters';

interface OrderDetailScreenProps {
  orderId: string;
  onBack: () => void;
}

const REJECT_REASONS = [
  'Kitchen capacity full',
  'Item unavailable today',
  'Outside delivery zone',
  'Customer requested cancellation',
];

export function OrderDetailScreen({ orderId, onBack }: OrderDetailScreenProps) {
  const {
    orders,
    fetchOrderDetail,
    acceptOrder,
    rejectOrder,
    advanceOrderStatus,
  } = useAppState();
  const order = orders.find((o) => o.id === orderId);

  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState(REJECT_REASONS[0]);

  useEffect(() => {
    fetchOrderDetail(orderId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (!order) {
    return (
      <View style={styles.missingBox}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.missingText}>Loading order details...</Text>
        <TouchableOpacity onPress={onBack} style={styles.backFallbackBtn}>
          <Text style={styles.backFallbackText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const meta = STATUS_META[order.status];

  const handleCall = () => {
    const cleanPhone = order.customerPhone.replace(/\s+/g, '');
    Linking.openURL(`tel:${cleanPhone}`).catch(() => {});
  };

  const handleOpenMaps = () => {
    const url =
      order.locationVerified && order.latitude && order.longitude
        ? `https://maps.google.com/?q=${order.latitude},${order.longitude}`
        : `https://maps.google.com/?q=${encodeURIComponent(order.deliveryAddress)}`;
    Linking.openURL(url).catch(() => {});
  };

  const runAction = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusyAction(true);
    setActionError(null);
    const res = await fn();
    setBusyAction(false);
    if (!res.ok) {
      setActionError(res.error || 'Action failed. Check connection and retry.');
    }
  };

  const handleRejectConfirm = async () => {
    setRejectModalOpen(false);
    await runAction(() => rejectOrder(order.id, rejectReason));
  };

  const renderContextualActions = () => {
    const nextActionMap: Partial<
      Record<
        AdminOrderStatus,
        {
          label: string;
          next: 'PREPARING' | 'READY' | 'OUT_FOR_DELIVERY' | 'DELIVERED';
          color: string;
          icon: keyof typeof Ionicons.glyphMap;
        }
      >
    > = {
      ACCEPTED: {
        label: 'START PREPARATION',
        next: 'PREPARING',
        color: COLORS.accent,
        icon: 'flame-outline',
      },
      PREPARING: {
        label: 'READY FOR DELIVERY',
        next: 'READY',
        color: COLORS.purple,
        icon: 'cube-outline',
      },
      READY: {
        label: 'OUT FOR DELIVERY',
        next: 'OUT_FOR_DELIVERY',
        color: COLORS.blue,
        icon: 'bicycle-outline',
      },
      OUT_FOR_DELIVERY: {
        label: 'MARK AS DELIVERED',
        next: 'DELIVERED',
        color: COLORS.green,
        icon: 'checkmark-done-circle',
      },
    };

    if (order.status === 'NEW') {
      return (
        <View style={styles.actionsWrap}>
          <TouchableOpacity
            onPress={() => runAction(() => acceptOrder(order.id))}
            disabled={busyAction}
            activeOpacity={0.85}
            style={[styles.primaryActionBtn, { backgroundColor: COLORS.green }]}
          >
            {busyAction ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={22} color={COLORS.white} />
                <Text style={styles.primaryActionText}>ACCEPT ORDER</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setRejectModalOpen(true)}
            disabled={busyAction}
            activeOpacity={0.85}
            style={styles.rejectActionBtn}
          >
            <Ionicons name="close-circle-outline" size={22} color={COLORS.red} />
            <Text style={styles.rejectActionText}>REJECT ORDER</Text>
          </TouchableOpacity>
        </View>
      );
    }

    const single = nextActionMap[order.status];
    if (single) {
      return (
        <View style={styles.actionsWrap}>
          <TouchableOpacity
            onPress={() => runAction(() => advanceOrderStatus(order.id, single.next))}
            disabled={busyAction}
            activeOpacity={0.85}
            style={[styles.primaryActionBtn, { backgroundColor: single.color }]}
          >
            {busyAction ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Ionicons name={single.icon} size={22} color={COLORS.white} />
                <Text style={styles.primaryActionText}>{single.label}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      );
    }

    return null;
  };

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} activeOpacity={0.75}>
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.topOrderNum}>{order.orderNumber}</Text>
        </View>
        <View
          style={[
            styles.statusPill,
            { backgroundColor: meta.bg, borderColor: meta.border },
          ]}
        >
          <Text style={[styles.statusPillText, { color: meta.text }]}>
            {meta.shortLabel}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* SPECIAL INSTRUCTIONS - ALWAYS PROMINENT, NEVER COLLAPSED */}
        <View
          style={[
            styles.noteHighlight,
            !order.specialInstructions && styles.noteMutedHighlight,
          ]}
        >
          <View style={styles.noteHead}>
            <Ionicons
              name={order.specialInstructions ? 'warning' : 'chatbubble-ellipses-outline'}
              size={20}
              color={order.specialInstructions ? COLORS.amber : COLORS.textMuted}
            />
            <Text
              style={[
                styles.noteTitle,
                !order.specialInstructions && { color: COLORS.textMuted },
              ]}
            >
              CUSTOMER SPECIAL INSTRUCTIONS
            </Text>
          </View>
          <Text style={styles.noteBody}>
            {order.specialInstructions
              ? order.specialInstructions
              : 'No special cooking or delivery instructions provided.'}
          </Text>
        </View>

        {!!actionError && (
          <View style={styles.errBox}>
            <Ionicons name="alert-circle" size={18} color={COLORS.red} />
            <Text style={styles.errText}>{actionError}</Text>
          </View>
        )}

        {renderContextualActions()}

        {/* CUSTOMER DETAILS */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>CUSTOMER DETAILS</Text>
          <Text style={styles.custName}>{order.customerName}</Text>
          <Text style={styles.custAddr}>{order.deliveryAddress}</Text>
          {!!order.landmark && (
            <Text style={styles.landmark}>Landmark: {order.landmark}</Text>
          )}
          <View style={styles.geoRow}>
            <Ionicons
              name={order.locationVerified ? 'location' : 'location-outline'}
              size={15}
              color={order.locationVerified ? COLORS.green : COLORS.amber}
            />
            <Text style={styles.geoText}>
              {order.sector}
              {order.locality ? ` • ${order.locality}` : ''}
              {order.distanceKm
                ? ` • ${order.distanceKm} km (${order.directionFromKitchen})`
                : ' • Coordinates unverified'}
            </Text>
          </View>

          <View style={styles.custActionRow}>
            <TouchableOpacity onPress={handleCall} activeOpacity={0.8} style={styles.callBtn}>
              <Ionicons name="call" size={18} color={COLORS.white} />
              <Text style={styles.callBtnText}>Call {order.customerPhone}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleOpenMaps} activeOpacity={0.8} style={styles.mapBtn}>
              <Ionicons name="navigate" size={18} color={COLORS.accentDark} />
              <Text style={styles.mapBtnText}>Maps</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ORDER DETAILS */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>ORDER DETAILS</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Order Type</Text>
            <Text style={styles.infoValStrong}>
              {order.orderType === 'subscription' ? 'Subscription Order' : 'Regular Order'}
            </Text>
          </View>
          {!!order.subscriptionRef && (
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Subscription Ref</Text>
              <Text style={styles.infoVal}>{order.subscriptionRef}</Text>
            </View>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Ordered At</Text>
            <Text style={styles.infoVal}>{formatISTDateTime(order.orderCreatedAt)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Preferred Delivery</Text>
            <Text style={styles.infoValStrong}>
              {order.preferredDeliveryTime || 'ASAP'}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Payment Status</Text>
            <Text style={styles.infoVal}>
              {order.paymentMethod || 'Recorded'} ({order.paymentStatus})
            </Text>
          </View>

          <View style={styles.itemsList}>
            {order.items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <Text style={styles.itemQty}>{item.quantity} ×</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  {Array.isArray(item.extras) && item.extras.length > 0 && (
                    <Text style={styles.itemExtras}>
                      Extras: {item.extras.map((e: any) => e?.name || String(e)).join(', ')}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* STATUS AUDIT HISTORY */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>STATUS TIMELINE (POSTGRESQL AUDIT)</Text>
          {(order.statusHistory || []).map((ev) => (
            <View key={ev.id} style={styles.timelineRow}>
              <View style={styles.timelineDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.timelineTitle}>
                  {ev.toStatus} {ev.syncedToWebsite ? '• Synced' : ''}
                </Text>
                <Text style={styles.timelineMeta}>
                  {formatISTDateTime(ev.createdAt)} • {ev.actorName}
                </Text>
                {!!ev.note && <Text style={styles.timelineNote}>{ev.note}</Text>}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Reject Confirmation Modal */}
      <Modal
        visible={rejectModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reject This Order?</Text>
            <Text style={styles.modalSub}>
              Rejecting {order.orderNumber} will sync cancellation to the website and stop the repeating order alert.
            </Text>

            <View style={styles.reasonsList}>
              {REJECT_REASONS.map((r) => {
                const selected = rejectReason === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setRejectReason(r)}
                    style={[styles.reasonChip, selected && styles.reasonChipSelected]}
                  >
                    <Text
                      style={[
                        styles.reasonText,
                        selected && styles.reasonTextSelected,
                      ]}
                    >
                      {r}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Or type custom reason..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.reasonInput}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setRejectModalOpen(false)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Keep Order</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleRejectConfirm}
                style={styles.confirmRejectBtn}
              >
                <Text style={styles.confirmRejectText}>Confirm Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingRight: 8 },
  backText: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  topOrderNum: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill, borderWidth: 1 },
  statusPillText: { fontSize: 10.5, fontWeight: '800' },
  scrollContent: { padding: 16, paddingBottom: 34 },
  noteHighlight: {
    backgroundColor: COLORS.amberBg,
    borderWidth: 2,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.lg,
    padding: 14,
    marginBottom: 14,
  },
  noteMutedHighlight: {
    backgroundColor: COLORS.surfaceAlt,
    borderColor: COLORS.border,
    borderWidth: 1,
  },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  noteTitle: { fontSize: 12, fontWeight: '900', color: '#92400E', letterSpacing: 0.4 },
  noteBody: { fontSize: 15.5, fontWeight: '700', color: COLORS.textPrimary, lineHeight: 22 },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: RADII.md,
    padding: 12,
    marginBottom: 12,
  },
  errText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.red },
  actionsWrap: { gap: 10, marginBottom: 14 },
  primaryActionBtn: {
    minHeight: 54,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryActionText: { color: COLORS.white, fontSize: 16, fontWeight: '900' },
  rejectActionBtn: {
    minHeight: 50,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderColor: COLORS.red,
    backgroundColor: COLORS.redSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  rejectActionText: { color: COLORS.red, fontSize: 15, fontWeight: '800' },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  custName: { fontSize: 19, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 4 },
  custAddr: { fontSize: 15, color: COLORS.textSecondary, lineHeight: 21 },
  landmark: { fontSize: 13.5, color: COLORS.textMuted, marginTop: 4 },
  geoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  geoText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary, flex: 1 },
  custActionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  callBtn: {
    flex: 2,
    backgroundColor: COLORS.green,
    minHeight: 46,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  callBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  mapBtn: {
    flex: 1,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: '#FDBA74',
    minHeight: 46,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mapBtnText: { color: COLORS.accentDark, fontSize: 14, fontWeight: '800' },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
    gap: 12,
  },
  infoKey: { fontSize: 13.5, color: COLORS.textMuted },
  infoVal: { fontSize: 14, fontWeight: '600', color: COLORS.textPrimary, textAlign: 'right', flexShrink: 1 },
  infoValStrong: { fontSize: 14.5, fontWeight: '800', color: COLORS.textPrimary, textAlign: 'right' },
  itemsList: { borderTopWidth: 1, borderTopColor: '#F1EAE0', paddingTop: 10, marginTop: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  itemQty: { fontSize: 15, fontWeight: '800', color: COLORS.accentDark, minWidth: 28 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  itemExtras: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2 },
  timelineRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.accent, marginTop: 5 },
  timelineTitle: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  timelineMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  timelineNote: { fontSize: 12.5, color: COLORS.textSecondary, marginTop: 2 },
  missingBox: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg, padding: 20, gap: 12 },
  missingText: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  backFallbackBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 18, paddingVertical: 10, borderRadius: RADII.md },
  backFallbackText: { color: COLORS.white, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(29, 17, 12, 0.6)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: COLORS.surface, borderRadius: RADII.lg, padding: 18 },
  modalTitle: { fontSize: 19, fontWeight: '800', color: COLORS.textPrimary },
  modalSub: { fontSize: 13.5, color: COLORS.textMuted, marginTop: 4, marginBottom: 12 },
  reasonsList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  reasonChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  reasonChipSelected: { backgroundColor: COLORS.redSoft, borderColor: COLORS.red },
  reasonText: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  reasonTextSelected: { color: COLORS.red, fontWeight: '800' },
  reasonInput: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, minHeight: 46, borderRadius: RADII.md, backgroundColor: COLORS.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontWeight: '800', color: COLORS.textPrimary },
  confirmRejectBtn: { flex: 1, minHeight: 46, borderRadius: RADII.md, backgroundColor: COLORS.red, alignItems: 'center', justifyContent: 'center' },
  confirmRejectText: { fontWeight: '800', color: COLORS.white },
});
