import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme/theme';
import { Order, STATUS_META } from '../types/order';
import { formatISTTime, getOrderItemsSummary, getTotalItemCount } from '../utils/formatters';

interface OrderCardProps {
  order: Order;
  onPress: () => void;
  onQuickAccept?: () => void;
}

export function OrderCard({ order, onPress, onQuickAccept }: OrderCardProps) {
  const statusMeta = STATUS_META[order.status];
  const isNew = order.status === 'NEW';
  const itemCount = getTotalItemCount(order.items);

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.card, isNew && styles.cardNew]}
    >
      <View style={styles.topRow}>
        <View style={styles.idRow}>
          {isNew && <View style={styles.pulseDot} />}
          <Text style={styles.orderNum}>{order.orderNumber}</Text>
          {order.orderType === 'subscription' && (
            <View style={styles.subTag}>
              <Text style={styles.subTagText}>SUBSCRIPTION</Text>
            </View>
          )}
        </View>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: statusMeta.bg, borderColor: statusMeta.border },
          ]}
        >
          <Text style={[styles.statusText, { color: statusMeta.text }]}>
            {statusMeta.shortLabel}
          </Text>
        </View>
      </View>

      <View style={styles.midRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.customerName} numberOfLines={1}>
            {order.customerName}
          </Text>
          <Text style={styles.itemsText} numberOfLines={2}>
            {itemCount} item{itemCount > 1 ? 's' : ''} • {getOrderItemsSummary(order.items)}
          </Text>
          <Text style={styles.locText} numberOfLines={1}>
            {order.sector}
            {order.distanceKm ? ` (${order.distanceKm} km ${order.directionFromKitchen})` : ''}
          </Text>
        </View>
      </View>

      {!!order.specialInstructions && (
        <View style={styles.noteStrip}>
          <Ionicons name="alert-circle" size={16} color={COLORS.amber} />
          <Text style={styles.noteText} numberOfLines={2}>
            Note: {order.specialInstructions}
          </Text>
        </View>
      )}

      <View style={styles.footerRow}>
        <View style={styles.timeCol}>
          <View style={styles.timeChip}>
            <Ionicons name="time-outline" size={14} color={COLORS.textMuted} />
            <Text style={styles.timeText}>Ordered {formatISTTime(order.orderCreatedAt)}</Text>
          </View>
          <View style={styles.timeChip}>
            <Ionicons name="bicycle-outline" size={14} color={COLORS.accentDark} />
            <Text style={styles.deliveryText}>
              Deliver {order.preferredDeliveryTime || 'ASAP'}
            </Text>
          </View>
        </View>

        {isNew && onQuickAccept ? (
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              onQuickAccept();
            }}
            activeOpacity={0.85}
            style={styles.acceptBtn}
          >
            <Ionicons name="checkmark-circle" size={17} color={COLORS.white} />
            <Text style={styles.acceptBtnText}>ACCEPT</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.openHint}>
            <Text style={styles.openHintText}>Open</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardNew: {
    borderColor: COLORS.amberBorder,
    borderWidth: 2,
    backgroundColor: '#FFFDF8',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  idRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  pulseDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.accent },
  orderNum: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  subTag: {
    backgroundColor: COLORS.purpleSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  subTagText: { fontSize: 10, fontWeight: '800', color: COLORS.purple },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  statusText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3 },
  midRow: { marginBottom: 10 },
  customerName: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 3 },
  itemsText: { fontSize: 14.5, color: COLORS.textSecondary, lineHeight: 19 },
  locText: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 3, fontWeight: '600' },
  noteStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
  },
  noteText: { flex: 1, fontSize: 13, fontWeight: '700', color: '#78350F', lineHeight: 18 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F1EAE0',
    paddingTop: 10,
    gap: 8,
  },
  timeCol: { flex: 1, gap: 3 },
  timeChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timeText: { fontSize: 12.5, color: COLORS.textMuted, fontWeight: '500' },
  deliveryText: { fontSize: 13, color: COLORS.accentDark, fontWeight: '700' },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.green,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADII.md,
    minHeight: 44,
  },
  acceptBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '800' },
  openHint: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  openHintText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
});
