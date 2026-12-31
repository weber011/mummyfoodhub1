import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppState } from '../context/AppStateContext';
import { OrderCard } from '../components/OrderCard';
import { COLORS, RADII } from '../theme/theme';

export function HomeScreen() {
  const {
    orders,
    orderCounts,
    ordersLoading,
    connectionError,
    refreshOrders,
    acceptOrder,
    openOrderDetails,
    setActiveTab,
    setOrdersFilter,
    businessSettings,
    integrations,
    toggleDeliveryAvailability,
  } = useAppState();

  const [togglingDelivery, setTogglingDelivery] = useState(false);
  const [deliveryFeedback, setDeliveryFeedback] = useState<string | null>(null);

  const newOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'NEW')
        .sort(
          (a, b) =>
            new Date(b.orderCreatedAt).getTime() - new Date(a.orderCreatedAt).getTime()
        ),
    [orders]
  );

  const isDeliveryOpen = businessSettings?.deliveryOpen ?? true;

  const handleToggleDelivery = async () => {
    const nextOpen = !isDeliveryOpen;
    setTogglingDelivery(true);
    setDeliveryFeedback(null);
    const res = await toggleDeliveryAvailability(nextOpen);
    setTogglingDelivery(false);

    if (!res.ok) {
      if (Platform.OS !== 'web') {
        Alert.alert('Website Sync Failed', res.error || 'Could not change delivery status.');
      }
      setDeliveryFeedback(res.error || 'Could not update website.');
      return;
    }

    if (res.warning) {
      setDeliveryFeedback(res.warning);
    } else {
      setDeliveryFeedback(
        nextOpen ? 'Delivery OPEN confirmed on website.' : 'Delivery CLOSED confirmed on website.'
      );
    }
  };

  const handleQuickAccept = async (orderId: string) => {
    const res = await acceptOrder(orderId);
    if (!res.ok && Platform.OS !== 'web') {
      Alert.alert('Accept Failed', res.error || 'Please retry.');
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={ordersLoading}
            onRefresh={() => refreshOrders(true)}
            colors={[COLORS.accent]}
          />
        }
      >
        {/* Top Brand Header */}
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <Image
              // eslint-disable-next-line @typescript-eslint/no-require-imports
              source={require('../../assets/logo.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>MummyFood Hub</Text>
              <Text style={styles.subtitle}>Live Website Order Desk</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => refreshOrders(true)}
            style={styles.syncBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="refresh" size={20} color={COLORS.accentDark} />
            <Text style={styles.syncBtnText}>Sync</Text>
          </TouchableOpacity>
        </View>

        {!!connectionError && (
          <View style={styles.errorBanner}>
            <Ionicons name="cloud-offline-outline" size={20} color={COLORS.red} />
            <Text style={styles.errorBannerText}>{connectionError}</Text>
          </View>
        )}

        {/* Prominent Delivery Open/Close Toggle (Section 12) */}
        <View
          style={[
            styles.deliveryCard,
            isDeliveryOpen ? styles.deliveryOpenCard : styles.deliveryClosedCard,
          ]}
        >
          <View style={styles.deliveryTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.deliveryOverline}>WEBSITE DELIVERY STATUS</Text>
              <Text
                style={[
                  styles.deliveryHeadline,
                  { color: isDeliveryOpen ? COLORS.green : COLORS.red },
                ]}
              >
                {isDeliveryOpen ? 'DELIVERY OPEN' : 'DELIVERY CLOSED'}
              </Text>
              <Text style={styles.deliverySyncSub}>
                {integrations?.websiteSupportsDeliveryToggle
                  ? 'Synchronized with live website'
                  : 'Requires website deliveryOpen check to pause checkout'}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleToggleDelivery}
              disabled={togglingDelivery}
              activeOpacity={0.85}
              style={[
                styles.deliveryBtn,
                { backgroundColor: isDeliveryOpen ? COLORS.red : COLORS.green },
              ]}
            >
              {togglingDelivery ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.deliveryBtnText}>
                  {isDeliveryOpen ? 'CLOSE DELIVERY' : 'OPEN DELIVERY'}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          {!!deliveryFeedback && (
            <Text style={styles.deliveryFeedback}>{deliveryFeedback}</Text>
          )}
        </View>

        {/* Clean Operational Order Counts (NO revenue/sales figures per Section 10) */}
        <View style={styles.grid}>
          <TouchableOpacity
            activeOpacity={0.8}
            style={[
              styles.kpiCard,
              orderCounts.newCount > 0 && styles.kpiCardAlert,
            ]}
            onPress={() => {
              setOrdersFilter('new');
              setActiveTab('orders');
            }}
          >
            <Text
              style={[
                styles.kpiLabel,
                orderCounts.newCount > 0 && { color: COLORS.amber },
              ]}
            >
              NEW ORDERS
            </Text>
            <Text
              style={[
                styles.kpiValue,
                orderCounts.newCount > 0 && { color: COLORS.accentDark },
              ]}
            >
              {orderCounts.newCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.kpiCard}
            onPress={() => {
              setOrdersFilter('new');
              setActiveTab('orders');
            }}
          >
            <Text style={styles.kpiLabel}>PENDING ALERTS</Text>
            <Text style={[styles.kpiValue, { color: COLORS.amber }]}>
              {orderCounts.newCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.kpiCard}
            onPress={() => {
              setOrdersFilter('active');
              setActiveTab('orders');
            }}
          >
            <Text style={styles.kpiLabel}>ACTIVE ORDERS</Text>
            <Text style={[styles.kpiValue, { color: COLORS.blue }]}>
              {orderCounts.activeCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.kpiCard}
            onPress={() => setActiveTab('orders')}
          >
            <Text style={styles.kpiLabel}>TODAY&apos;S ORDERS</Text>
            <Text style={[styles.kpiValue, { color: COLORS.green }]}>
              {orderCounts.todayTotal}
            </Text>
          </TouchableOpacity>
        </View>

        {/* New Orders Requiring Immediate Accept/Reject */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>New Orders</Text>
            {newOrders.length > 0 && (
              <View style={styles.pendingPill}>
                <Text style={styles.pendingPillText}>{newOrders.length} Waiting</Text>
              </View>
            )}
          </View>
          <TouchableOpacity
            onPress={() => {
              setOrdersFilter('new');
              setActiveTab('orders');
            }}
          >
            <Text style={styles.viewAllText}>View All</Text>
          </TouchableOpacity>
        </View>

        {newOrders.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="checkmark-done-circle-outline" size={40} color={COLORS.green} />
            <Text style={styles.emptyTitle}>No Pending New Orders</Text>
            <Text style={styles.emptySub}>
              Incoming orders from the website sync automatically within seconds.
            </Text>
          </View>
        ) : (
          newOrders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onPress={() => openOrderDetails(order.id)}
              onQuickAccept={() => handleQuickAccept(order.id)}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 28 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 10,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  logo: { width: 46, height: 46, borderRadius: 12 },
  title: { fontSize: 20, fontWeight: '900', color: COLORS.textPrimary },
  subtitle: { fontSize: 12.5, fontWeight: '600', color: COLORS.textMuted },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: '#FDBA74',
  },
  syncBtnText: { fontSize: 13, fontWeight: '800', color: COLORS.accentDark },
  errorBanner: {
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
  errorBannerText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.red },
  deliveryCard: {
    borderRadius: RADII.lg,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1.5,
  },
  deliveryOpenCard: { backgroundColor: '#F4FBF4', borderColor: '#86EFAC' },
  deliveryClosedCard: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  deliveryTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deliveryOverline: { fontSize: 10.5, fontWeight: '800', color: COLORS.textMuted },
  deliveryHeadline: { fontSize: 19, fontWeight: '900', marginTop: 2 },
  deliverySyncSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  deliveryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.md,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deliveryBtnText: { color: COLORS.white, fontSize: 12.5, fontWeight: '900' },
  deliveryFeedback: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  kpiCard: {
    width: '48.3%',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiCardAlert: {
    backgroundColor: '#FFF8EB',
    borderColor: COLORS.amberBorder,
    borderWidth: 1.5,
  },
  kpiLabel: { fontSize: 11.5, fontWeight: '800', color: COLORS.textMuted },
  kpiValue: { fontSize: 28, fontWeight: '900', color: COLORS.textPrimary, marginTop: 6 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 19, fontWeight: '800', color: COLORS.textPrimary },
  pendingPill: {
    backgroundColor: COLORS.red,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  pendingPillText: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  viewAllText: { fontSize: 14, fontWeight: '700', color: COLORS.accentDark },
  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: COLORS.textPrimary, marginTop: 8 },
  emptySub: { fontSize: 13.5, color: COLORS.textMuted, textAlign: 'center', marginTop: 4 },
});
