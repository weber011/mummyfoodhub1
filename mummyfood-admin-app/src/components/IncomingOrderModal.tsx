import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme/theme';
import { Order } from '../types/order';
import { formatISTTime } from '../utils/formatters';

interface IncomingOrderModalProps {
  order: Order | null;
  onAcceptNow: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenOrder: (orderId: string) => void;
  onDismiss: () => void;
}

export function IncomingOrderModal({
  order,
  onAcceptNow,
  onOpenOrder,
  onDismiss,
}: IncomingOrderModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!order) return null;

  const handleAccept = async () => {
    setSubmitting(true);
    setErrMsg(null);
    const res = await onAcceptNow(order.id);
    setSubmitting(false);
    if (!res.ok) {
      setErrMsg(res.error || 'Failed to accept order. Please retry.');
    }
  };

  return (
    <Modal
      visible={!!order}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.bellCircle}>
              <Ionicons name="notifications" size={26} color={COLORS.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTag}>SOUND REPEATS UNTIL ACCEPT / REJECT</Text>
              <Text style={styles.headerTitle}>NEW ORDER RECEIVED!</Text>
            </View>
            <TouchableOpacity onPress={onDismiss} style={styles.closeBtn} hitSlop={10}>
              <Ionicons name="close" size={22} color={COLORS.white} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body}>
            <View style={styles.orderRow}>
              <Text style={styles.orderNum}>ORDER ID: {order.orderNumber}</Text>
              <Text style={styles.timeBadge}>{formatISTTime(order.orderCreatedAt)}</Text>
            </View>

            <Text style={styles.customerName}>{order.customerName}</Text>
            <Text style={styles.customerMeta}>
              {order.customerPhone} • {order.sector}
            </Text>

            <View style={styles.summaryBox}>
              {order.items.map((item) => (
                <View key={item.id} style={styles.itemLine}>
                  <Text style={styles.itemQty}>{item.quantity} ×</Text>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                </View>
              ))}
            </View>

            <View style={styles.deliveryRow}>
              <Ionicons name="bicycle" size={18} color={COLORS.accentDark} />
              <Text style={styles.deliveryText}>
                Delivery: {order.preferredDeliveryTime || 'ASAP'}
              </Text>
            </View>

            {!!order.specialInstructions && (
              <View style={styles.noteBox}>
                <Text style={styles.noteTitle}>SPECIAL INSTRUCTIONS:</Text>
                <Text style={styles.noteBody}>{order.specialInstructions}</Text>
              </View>
            )}

            {!!errMsg && (
              <View style={styles.errBox}>
                <Text style={styles.errText}>{errMsg}</Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={handleAccept}
              disabled={submitting}
              activeOpacity={0.85}
              style={[styles.btn, styles.acceptBtn]}
            >
              {submitting ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={20} color={COLORS.white} />
                  <Text style={styles.btnText}>ACCEPT ORDER (STOP ALERT)</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onOpenOrder(order.id)}
              activeOpacity={0.85}
              style={[styles.btn, styles.openBtn]}
            >
              <Ionicons name="eye-outline" size={20} color={COLORS.textPrimary} />
              <Text style={styles.openBtnText}>OPEN ORDER DETAILS</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(29, 17, 12, 0.72)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    overflow: 'hidden',
    maxHeight: '86%',
    borderWidth: 2,
    borderColor: COLORS.accent,
  },
  header: {
    backgroundColor: COLORS.accent,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bellCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTag: { color: '#FFE5DC', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  headerTitle: { color: COLORS.white, fontSize: 19, fontWeight: '900', marginTop: 1 },
  closeBtn: { padding: 4 },
  body: { padding: 16 },
  orderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  orderNum: { fontSize: 13, fontWeight: '800', color: COLORS.accentDark },
  timeBadge: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  customerName: { fontSize: 22, fontWeight: '800', color: COLORS.textPrimary },
  customerMeta: { fontSize: 14, color: COLORS.textSecondary, marginTop: 2, marginBottom: 12 },
  summaryBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    marginBottom: 12,
  },
  itemLine: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6, gap: 6 },
  itemQty: { fontSize: 15, fontWeight: '800', color: COLORS.accentDark, minWidth: 30 },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: COLORS.textPrimary },
  deliveryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    marginBottom: 10,
  },
  deliveryText: { fontSize: 14, fontWeight: '700', color: COLORS.accentDark, flex: 1 },
  noteBox: {
    backgroundColor: COLORS.amberBg,
    borderWidth: 1.5,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.sm,
    padding: 12,
  },
  noteTitle: { fontSize: 11.5, fontWeight: '800', color: '#92400E', marginBottom: 3 },
  noteBody: { fontSize: 14.5, fontWeight: '700', color: COLORS.textPrimary },
  errBox: {
    marginTop: 10,
    backgroundColor: COLORS.redSoft,
    padding: 10,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  errText: { fontSize: 13, fontWeight: '700', color: COLORS.red },
  actions: {
    padding: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 10,
  },
  btn: {
    minHeight: 52,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  acceptBtn: { backgroundColor: COLORS.green },
  openBtn: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  btnText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
  openBtnText: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800' },
});
