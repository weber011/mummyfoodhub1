import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppState } from '../context/AppStateContext';
import { OrderCard } from '../components/OrderCard';
import { COLORS, RADII } from '../theme/theme';
import { OrdersFilter } from '../types/order';

const FILTERS: { key: OrdersFilter; label: string }[] = [
  { key: 'new', label: 'New' },
  { key: 'active', label: 'Active' },
  { key: 'completed', label: 'Completed' },
];

export function OrdersScreen() {
  const {
    orders,
    orderCounts,
    ordersLoading,
    ordersFilter,
    setOrdersFilter,
    openOrderDetails,
    acceptOrder,
    refreshOrders,
  } = useAppState();
  const [query, setQuery] = useState('');

  const counts = {
    new: orderCounts.newCount,
    active: orderCounts.activeCount,
    completed: orderCounts.completedCount,
  };

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (ordersFilter === 'new') return o.status === 'NEW';
        if (ordersFilter === 'active') {
          return (
            o.status === 'ACCEPTED' ||
            o.status === 'PREPARING' ||
            o.status === 'READY' ||
            o.status === 'OUT_FOR_DELIVERY'
          );
        }
        return o.status === 'DELIVERED' || o.status === 'REJECTED';
      })
      .filter((o) => {
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.sector.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          new Date(b.orderCreatedAt).getTime() - new Date(a.orderCreatedAt).getTime()
      );
  }, [orders, ordersFilter, query]);

  const handleQuickAccept = async (orderId: string) => {
    const res = await acceptOrder(orderId);
    if (!res.ok && Platform.OS !== 'web') {
      Alert.alert('Accept Failed', res.error || 'Please retry.');
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.topControls}>
        <Text style={styles.pageTitle}>Orders</Text>

        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={20} color={COLORS.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search Order ID, name, phone, sector..."
            placeholderTextColor={COLORS.textMuted}
            style={styles.searchInput}
          />
          {!!query && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const active = ordersFilter === f.key;
            const count = counts[f.key];
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setOrdersFilter(f.key)}
                activeOpacity={0.8}
                style={[styles.filterBtn, active && styles.filterBtnActive]}
              >
                <Text
                  style={[styles.filterText, active && styles.filterTextActive]}
                  numberOfLines={1}
                >
                  {f.label}
                </Text>
                <View
                  style={[
                    styles.countPill,
                    active
                      ? styles.countPillActive
                      : f.key === 'new' && count > 0
                        ? styles.countPillAlert
                        : undefined,
                  ]}
                >
                  <Text
                    style={[
                      styles.countText,
                      active && styles.countTextActive,
                      !active && f.key === 'new' && count > 0 && { color: COLORS.white },
                    ]}
                  >
                    {count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={ordersLoading}
            onRefresh={() => refreshOrders(true)}
            colors={[COLORS.accent]}
          />
        }
      >
        {filteredOrders.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={38} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>No Orders Found</Text>
            <Text style={styles.emptySub}>
              {query
                ? 'Try clearing your search filter.'
                : `No ${ordersFilter} orders synced yet.`}
            </Text>
          </View>
        ) : (
          filteredOrders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onPress={() => openOrderDetails(order.id)}
              onQuickAccept={
                order.status === 'NEW' ? () => handleQuickAccept(order.id) : undefined
              }
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  topControls: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  pageTitle: { fontSize: 22, fontWeight: '900', color: COLORS.textPrimary, marginBottom: 10 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    minHeight: 46,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 15, color: COLORS.textPrimary, paddingVertical: 8 },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 8,
  },
  filterBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  filterText: { fontSize: 14, fontWeight: '800', color: COLORS.textSecondary },
  filterTextActive: { color: COLORS.white },
  countPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countPillActive: { backgroundColor: 'rgba(255,255,255,0.25)' },
  countPillAlert: { backgroundColor: COLORS.red },
  countText: { fontSize: 12, fontWeight: '800', color: COLORS.textPrimary },
  countTextActive: { color: COLORS.white },
  listContent: { padding: 16, paddingBottom: 28 },
  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: COLORS.textPrimary, marginTop: 8 },
  emptySub: { fontSize: 13.5, color: COLORS.textMuted, marginTop: 4, textAlign: 'center' },
});
