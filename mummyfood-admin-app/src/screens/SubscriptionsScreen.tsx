import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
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
import { COLORS, RADII } from '../theme/theme';
import {
  DailySubscriptionOrder,
  Subscription,
  SubscriptionPlan,
  SubscriptionRequest,
  ThaliSelection,
} from '../types/order';
import { apiRequest } from '../services/apiClient';
import { addDaysYmd, getTodayISTKey, isWithinDeliveredEditWindow } from '../utils/formatters';
import {
  DeliveryLogModal,
  EditSubscriberModal,
  LogCustomDeliveryModal,
  MultiDaySkipModal,
  OfflineSubscriberModal,
  PlanEditorModal,
  SubscriberCalendarModal,
} from '../components/SubscriptionModals';

type SubSection = 'daily' | 'subscribers' | 'requests' | 'plans';
type SubFilter = 'active' | 'expiring' | 'expired' | 'paused' | 'cancelled' | 'all';
type PeriodMode = 'all' | 'monthly' | 'weekly' | 'daily';

export function SubscriptionsScreen() {
  const [section, setSection] = useState<SubSection>('subscribers');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Subscribers / Requests / Plans
  const [subFilter, setSubFilter] = useState<SubFilter>('all');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [summary, setSummary] = useState({
    activeCount: 0,
    expiringCount: 0,
    expiredCount: 0,
    pausedCount: 0,
    cancelledCount: 0,
    pendingRequestsCount: 0,
    totalCount: 0,
  });
  const didAutoPickFilter = useRef(false);

  // Daily Meals
  const [trackingDate, setTrackingDate] = useState(getTodayISTKey());
  const [mealFilter, setMealFilter] = useState<'all' | 'lunch' | 'dinner' | 'breakfast'>('all');
  const [dailyOrders, setDailyOrders] = useState<DailySubscriptionOrder[]>([]);
  const [thaliSelections, setThaliSelections] = useState<ThaliSelection[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [menuMsg, setMenuMsg] = useState<string | null>(null);

  // Modals
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [skipSub, setSkipSub] = useState<Subscription | null>(null);
  const [logSub, setLogSub] = useState<Subscription | null>(null);
  const [calendarSub, setCalendarSub] = useState<Subscription | null>(null);
  const [customLogSub, setCustomLogSub] = useState<Subscription | null>(null);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [planEditorOpen, setPlanEditorOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const q = new URLSearchParams({ filter: subFilter });
      if (search.trim()) q.set('search', search.trim());
      const res = await apiRequest<{
        subscriptions: Subscription[];
        requests: SubscriptionRequest[];
        plans: SubscriptionPlan[];
        summary: {
          activeCount: number;
          expiringCount: number;
          expiredCount: number;
          pausedCount: number;
          cancelledCount: number;
          pendingRequestsCount: number;
          totalCount?: number;
        };
      }>(`/api/subscriptions/overview?${q.toString()}`);
      setSubscriptions(res.subscriptions || []);
      setRequests(res.requests || []);
      setPlans(res.plans || []);
      if (res.summary) {
        setSummary({
          ...res.summary,
          totalCount: res.summary.totalCount ?? res.subscriptions?.length ?? 0,
        });
        if (!didAutoPickFilter.current) {
          didAutoPickFilter.current = true;
          if ((res.summary.activeCount || 0) > 0) {
            setSubFilter('active');
          } else {
            setSubFilter('all');
          }
        }
      }
      setErr(null);
    } catch (e: any) {
      setErr(e?.message || 'Unable to load subscriptions.');
    }
  }, [subFilter, search]);

  const loadDaily = useCallback(async () => {
    try {
      const q = new URLSearchParams({ date: trackingDate, mealType: mealFilter });
      const res = await apiRequest<{
        dailyOrders: DailySubscriptionOrder[];
        thaliSelections: ThaliSelection[];
      }>(`/api/subscriptions/daily-orders?${q.toString()}`);
      setDailyOrders(res.dailyOrders || []);
      setThaliSelections(res.thaliSelections || []);
      setErr(null);
    } catch (e: any) {
      setErr(e?.message || 'Unable to load daily subscription orders.');
    }
  }, [trackingDate, mealFilter]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadOverview(), loadDaily()]);
    setLoading(false);
  }, [loadOverview, loadDaily]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleSlotCountChange = async (
    item: DailySubscriptionOrder,
    nextCount: number
  ) => {
    const clamped = Math.max(0, Math.min(20, nextCount));
    setBusyKey(item.id);
    try {
      await apiRequest('/api/subscriptions/daily-orders/slot-count', {
        method: 'POST',
        body: {
          subscriptionId: item.externalSubId,
          userId: item.externalUserId,
          date: trackingDate,
          mealType: item.mealType,
          count: clamped,
        },
      });
      await refreshAll();
    } catch (e: any) {
      Alert.alert('Cannot Update Meal', e?.message || 'Failed to update slot count.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDailyStatus = async (item: DailySubscriptionOrder, status: 'delivered' | 'skipped') => {
    setBusyKey(item.id);
    try {
      await apiRequest(`/api/subscriptions/daily-orders/${item.externalMealId}`, {
        method: 'PATCH',
        body: { status, quantity: Math.max(1, item.quantity || 1), notifyCustomer: true },
      });
      await refreshAll();
    } catch (e: any) {
      Alert.alert('Update Failed', e?.message || 'Could not update meal status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePushMenuEmail = async (mealType: 'lunch' | 'dinner') => {
    setMenuMsg(null);
    setBusyKey(`email-${mealType}`);
    try {
      const res = await apiRequest<{ sentCount?: number }>('/api/subscriptions/daily-menu-email', {
        method: 'POST',
        body: { mealType, audience: 'all', date: trackingDate },
      });
      setMenuMsg(`Sent ${mealType.toUpperCase()} menu email to ${res.sentCount ?? 0} customer(s).`);
    } catch (e: any) {
      setMenuMsg(e?.message || 'Failed to send daily menu email.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubAction = async (
    sub: Subscription,
    updates: Record<string, unknown>,
    confirmLabel?: string
  ) => {
    const exec = async () => {
      try {
        await apiRequest(`/api/subscriptions/${sub.externalSubId}`, {
          method: 'PATCH',
          body: { updates },
        });
        await refreshAll();
      } catch (e: any) {
        Alert.alert('Update Failed', e?.message || 'Could not update subscription.');
      }
    };

    if (confirmLabel && Platform.OS !== 'web') {
      Alert.alert('Confirm Action', confirmLabel, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Confirm', onPress: exec },
      ]);
      return;
    }
    await exec();
  };

  const handleRenew = async (sub: Subscription) => {
    const baseEnd = sub.endDate && sub.endDate >= getTodayISTKey() ? sub.endDate : getTodayISTKey();
    const [y, m, d] = baseEnd.split('-').map(Number);
    const daysToAdd = sub.validityDays || 30;
    const nextEnd = new Date(Date.UTC(y, m - 1, d + daysToAdd)).toISOString().slice(0, 10);
    await handleSubAction(
      sub,
      {
        status: 'active',
        endDate: nextEnd,
        totalMeals: (sub.totalMeals || 0) + (sub.validityDays === 20 ? 12 : 30),
      },
      `Renew ${sub.customerName || sub.planName} until ${nextEnd}?`
    );
  };

  const handleRequestAction = async (reqItem: SubscriptionRequest, action: 'approve' | 'reject') => {
    setBusyKey(reqItem.externalReqId);
    try {
      await apiRequest(`/api/subscriptions/requests/${reqItem.externalReqId}`, {
        method: 'POST',
        body: { action },
      });
      await refreshAll();
    } catch (e: any) {
      Alert.alert('Request Error', e?.message || 'Failed to process request.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubSlotCountChange = async (
    sub: Subscription,
    mealType: 'breakfast' | 'lunch' | 'dinner',
    nextCount: number
  ) => {
    const clamped = Math.max(0, Math.min(20, nextCount));
    setBusyKey(`${sub.externalSubId}:${mealType}`);
    try {
      await apiRequest('/api/subscriptions/daily-orders/slot-count', {
        method: 'POST',
        body: {
          subscriptionId: sub.externalSubId,
          userId: sub.externalUserId,
          date: trackingDate,
          mealType,
          count: clamped,
        },
      });
      await refreshAll();
    } catch (e: any) {
      Alert.alert('Cannot Update Meal', e?.message || 'Failed to update meal slot count.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePlan = async (planData: Record<string, any>) => {
    const existingIdx = plans.findIndex((p) => p.externalPlanId === planData.id);
    const serialized = plans.map((p, i) =>
      i === existingIdx
        ? planData
        : {
            ...(p.rawPayload || {}),
            id: p.externalPlanId,
            name: p.name,
            price: p.price,
            duration: p.durationLabel,
            totalMeals: p.totalMeals,
            validityDays: p.validityDays,
            mealType: p.mealType,
            basePlan: p.basePlan,
            isActive: p.isActive,
          }
    );
    const next = existingIdx >= 0 ? serialized : [...serialized, planData];
    await apiRequest('/api/subscriptions/plans', {
      method: 'PUT',
      body: { subscriptionPlans: next },
    });
    await loadOverview();
  };

  const handleDeletePlan = async (idx: number) => {
    const exec = async () => {
      const next = plans
        .filter((_, i) => i !== idx)
        .map((p) => ({
          ...(p.rawPayload || {}),
          id: p.externalPlanId,
          name: p.name,
          price: p.price,
          isActive: p.isActive,
        }));
      try {
        await apiRequest('/api/subscriptions/plans', {
          method: 'PUT',
          body: { subscriptionPlans: next },
        });
        await loadOverview();
      } catch (e: any) {
        Alert.alert('Remove Failed', e?.message || 'Could not remove plan.');
      }
    };
    if (Platform.OS !== 'web') {
      Alert.alert('Remove Plan', `Remove "${plans[idx]?.name}" from website?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: exec },
      ]);
      return;
    }
    await exec();
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getTodayISTKey().slice(0, 7)]);
    subscriptions.forEach((s) => {
      if (s.startDate) set.add(s.startDate.slice(0, 7));
      if (s.endDate) set.add(s.endDate.slice(0, 7));
    });
    return Array.from(set).filter(Boolean).sort((a, b) => b.localeCompare(a));
  }, [subscriptions]);

  const filteredSubs = useMemo(() => {
    const weekStart = addDaysYmd(trackingDate, -6);
    return subscriptions.filter((sub) => {
      if (periodMode === 'daily') {
        if (sub.startDate > trackingDate || sub.endDate < trackingDate) return false;
      } else if (periodMode === 'weekly') {
        if (sub.startDate > trackingDate || sub.endDate < weekStart) return false;
      } else if (periodMode === 'monthly' && monthFilter !== 'all') {
        const sM = (sub.startDate || '').slice(0, 7);
        const eM = (sub.endDate || sub.startDate || '').slice(0, 7);
        if (!(sM <= monthFilter && eM >= monthFilter)) return false;
      }
      if (planFilter !== 'all') {
        const bp = sub.basePlan || sub.mealType || '';
        if (planFilter === 'basic' && bp !== 'basic') return false;
        if (planFilter === 'lunch' && bp !== 'lunch') return false;
        if (planFilter === 'dinner' && bp !== 'dinner') return false;
        if (
          planFilter === 'lunch_and_dinner' &&
          bp !== 'lunch_and_dinner' &&
          bp !== 'complete' &&
          bp !== 'both'
        ) {
          return false;
        }
        if (planFilter === 'full' && bp !== 'full') return false;
      }
      return true;
    });
  }, [subscriptions, periodMode, monthFilter, planFilter, trackingDate]);

  const handleTogglePlan = async (idx: number) => {
    const next = plans.map((p, i) =>
      i === idx
        ? { ...(p.rawPayload || {}), id: p.externalPlanId, name: p.name, price: p.price, isActive: !p.isActive }
        : { ...(p.rawPayload || {}), id: p.externalPlanId, name: p.name, price: p.price, isActive: p.isActive }
    );
    try {
      await apiRequest('/api/subscriptions/plans', {
        method: 'PUT',
        body: { subscriptionPlans: next },
      });
      await loadOverview();
    } catch (e: any) {
      Alert.alert('Plans Sync Failed', e?.message || 'Could not update website plans.');
    }
  };

  return (
    <View style={styles.screen}>
      {/* Top Header + 4 Segmented Sub-Sections */}
      <View style={styles.topBar}>
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>Subscriptions</Text>
          <TouchableOpacity
            onPress={() => setOfflineModalOpen(true)}
            style={styles.addOfflineBtn}
          >
            <Ionicons name="person-add-outline" size={16} color={COLORS.white} />
            <Text style={styles.addOfflineText}>Add Offline</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subTabsRow}
        >
          {[
            { key: 'subscribers', label: `Subscribers (${summary.totalCount || subscriptions.length})` },
            { key: 'daily', label: `Today's Meals (${dailyOrders.length})` },
            { key: 'requests', label: `Requests (${summary.pendingRequestsCount})` },
            { key: 'plans', label: `Plans (${plans.length})` },
          ].map((t) => {
            const active = section === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => setSection(t.key as SubSection)}
                style={[styles.subTab, active && styles.subTabActive]}
              >
                <Text style={[styles.subTabText, active && styles.subTabTextActive]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={refreshAll} colors={[COLORS.accent]} />
        }
      >
        {!!err && (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{err}</Text>
          </View>
        )}

        {/* ── 1. TODAY'S SUBSCRIPTION ORDERS ── */}
        {section === 'daily' && (
          <View>
            <View style={styles.controlsCard}>
              <Text style={styles.smallLabel}>TRACKING DATE (IST)</Text>
              <View style={styles.rowGap}>
                <TextInput
                  value={trackingDate}
                  onChangeText={setTrackingDate}
                  style={[styles.dateInput, { flex: 1 }]}
                  placeholder="YYYY-MM-DD"
                />
                <TouchableOpacity
                  onPress={() => setTrackingDate(getTodayISTKey())}
                  style={styles.todayBtn}
                >
                  <Text style={styles.todayBtnText}>Today</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.chipRow}>
                {(['all', 'lunch', 'dinner', 'breakfast'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setMealFilter(m)}
                    style={[styles.chip, mealFilter === m && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, mealFilter === m && styles.chipTextActive]}>
                      {m.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.emailRow}>
                <TouchableOpacity
                  onPress={() => handlePushMenuEmail('lunch')}
                  disabled={busyKey === 'email-lunch'}
                  style={styles.emailBtn}
                >
                  <Ionicons name="mail-outline" size={16} color={COLORS.accentDark} />
                  <Text style={styles.emailBtnText}>Push Lunch Menu</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handlePushMenuEmail('dinner')}
                  disabled={busyKey === 'email-dinner'}
                  style={styles.emailBtn}
                >
                  <Ionicons name="mail-outline" size={16} color={COLORS.accentDark} />
                  <Text style={styles.emailBtnText}>Push Dinner Menu</Text>
                </TouchableOpacity>
              </View>
              {!!menuMsg && <Text style={styles.menuMsg}>{menuMsg}</Text>}
            </View>

            {thaliSelections.length > 0 && (
              <View style={styles.thaliSection}>
                <Text style={styles.subHeading}>
                  Customer Thali Selections Today ({thaliSelections.length})
                </Text>
                {thaliSelections.map((t) => (
                  <View key={t.id} style={styles.thaliCard}>
                    <Text style={styles.thaliTitle}>
                      {t.customerName} • {t.mealType.toUpperCase()} ({t.thaliTitle})
                    </Text>
                    <Text style={styles.thaliBody}>
                      Sabjis: {t.selectedSabjis.join(', ')}
                      {t.breadOrRice ? ` • ${t.breadOrRice}` : ''}
                    </Text>
                    {!!t.notes && <Text style={styles.noteLine}>Note: {t.notes}</Text>}
                  </View>
                ))}
              </View>
            )}

            <Text style={styles.subHeading}>
              Scheduled Meals ({dailyOrders.length})
            </Text>

            {dailyOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  No subscription deliveries scheduled for {trackingDate}.
                </Text>
              </View>
            ) : (
              dailyOrders.map((item) => {
                const slotCount =
                  item.subscription?.dailyDeliveryMap?.[trackingDate]?.[item.mealType] ??
                  (item.status === 'delivered' || item.status === 'consumed' ? item.quantity : 0);
                const busy = busyKey === item.id;
                return (
                  <View key={item.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.custName}>{item.customerName || 'Subscriber'}</Text>
                        <Text style={styles.metaText}>
                          {item.mealType.toUpperCase()} • {item.deliveryTime || 'Standard Slot'} •{' '}
                          {(item.deliveryPreference || 'gate').toUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.statusTag}>
                        <Text style={styles.statusTagText}>{item.status.toUpperCase()}</Text>
                      </View>
                    </View>

                    {!!item.deliveryAddress && (
                      <Text style={styles.addrText}>
                        {item.sector ? `${item.sector} — ` : ''}
                        {item.deliveryAddress}
                      </Text>
                    )}

                    {!!item.menu && <Text style={styles.menuLine}>Menu: {item.menu}</Text>}

                    {!!item.specialInstructions && (
                      <View style={styles.noteBox}>
                        <Text style={styles.noteBoxText}>
                          Note: {item.specialInstructions}
                        </Text>
                      </View>
                    )}

                    {/* Slot Count Stepper (1x / 2x) + Quick Status */}
                    <View style={styles.mealActionRow}>
                      <View style={styles.stepper}>
                        <TouchableOpacity
                          disabled={busy}
                          onPress={() => handleSlotCountChange(item, slotCount - 1)}
                          style={styles.stepBtn}
                        >
                          <Ionicons name="remove" size={18} color={COLORS.textPrimary} />
                        </TouchableOpacity>
                        <Text style={styles.stepVal}>{slotCount}x</Text>
                        <TouchableOpacity
                          disabled={busy}
                          onPress={() => handleSlotCountChange(item, slotCount + 1)}
                          style={styles.stepBtn}
                        >
                          <Ionicons name="add" size={18} color={COLORS.textPrimary} />
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => handleDailyStatus(item, 'skipped')}
                        style={styles.skipMiniBtn}
                      >
                        <Text style={styles.skipMiniText}>Skip</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => handleDailyStatus(item, 'delivered')}
                        style={styles.delivMiniBtn}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color={COLORS.white} />
                        ) : (
                          <Text style={styles.delivMiniText}>Delivered</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ── 2. SUBSCRIBERS MANAGEMENT ── */}
        {section === 'subscribers' && (
          <View>
            <View style={styles.searchBar}>
              <Ionicons name="search-outline" size={18} color={COLORS.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search subscriber name, phone, sector..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.searchInput}
              />
            </View>

            {/* Status Filter Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {[
                { key: 'all', label: `All (${summary.totalCount || subscriptions.length})` },
                { key: 'active', label: `Active (${summary.activeCount})` },
                { key: 'expiring', label: `Expiring (${summary.expiringCount})` },
                { key: 'expired', label: `Expired (${summary.expiredCount})` },
                { key: 'paused', label: `Paused (${summary.pausedCount})` },
                { key: 'cancelled', label: `Cancelled (${summary.cancelledCount})` },
              ].map((f) => (
                <TouchableOpacity
                  key={f.key}
                  onPress={() => setSubFilter(f.key as SubFilter)}
                  style={[styles.chip, subFilter === f.key && styles.chipActive]}
                >
                  <Text
                    style={[styles.chipText, subFilter === f.key && styles.chipTextActive]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Period Mode (All / Monthly / Weekly / Daily) + Tick Date */}
            <View style={styles.controlsCard}>
              <View style={styles.chipRow}>
                {(['all', 'monthly', 'weekly', 'daily'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setPeriodMode(p)}
                    style={[styles.chip, periodMode === p && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, periodMode === p && styles.chipTextActive]}>
                      {p === 'all' ? 'All Time' : p.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {periodMode === 'monthly' && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                >
                  <TouchableOpacity
                    onPress={() => setMonthFilter('all')}
                    style={[styles.chip, monthFilter === 'all' && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, monthFilter === 'all' && styles.chipTextActive]}>
                      All Months
                    </Text>
                  </TouchableOpacity>
                  {availableMonths.map((m) => (
                    <TouchableOpacity
                      key={m}
                      onPress={() => setMonthFilter(m)}
                      style={[styles.chip, monthFilter === m && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, monthFilter === m && styles.chipTextActive]}>
                        {m}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {[
                  { key: 'all', label: 'All Plans' },
                  { key: 'basic', label: 'Basic (12)' },
                  { key: 'lunch', label: 'Lunch' },
                  { key: 'dinner', label: 'Dinner' },
                  { key: 'lunch_and_dinner', label: 'Lunch+Dinner' },
                  { key: 'full', label: 'Complete' },
                ].map((pf) => (
                  <TouchableOpacity
                    key={pf.key}
                    onPress={() => setPlanFilter(pf.key)}
                    style={[styles.chip, planFilter === pf.key && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, planFilter === pf.key && styles.chipTextActive]}>
                      {pf.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.rowGap}>
                <TextInput
                  value={trackingDate}
                  onChangeText={setTrackingDate}
                  style={[styles.dateInput, { flex: 1 }]}
                  placeholder="Tick Date YYYY-MM-DD"
                />
                <TouchableOpacity
                  onPress={() => setTrackingDate(getTodayISTKey())}
                  style={styles.todayBtn}
                >
                  <Text style={styles.todayBtnText}>Today</Text>
                </TouchableOpacity>
              </View>
            </View>

            {filteredSubs.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>No subscribers in this filter.</Text>
                {subFilter !== 'all' && (summary.totalCount || 0) > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      setSubFilter('all');
                      setPeriodMode('all');
                      setPlanFilter('all');
                    }}
                    style={[styles.todayBtn, { marginTop: 10, paddingVertical: 8 }]}
                  >
                    <Text style={styles.todayBtnText}>Show All {summary.totalCount} Subscribers</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              filteredSubs.map((sub) => {
                const daySlots = sub.dailyDeliveryMap?.[trackingDate] || {};
                const slotTs = sub.dailyDeliveryTimestamps?.[trackingDate] || {};
                const lunchCnt = daySlots.lunch ?? 0;
                const dinnerCnt = daySlots.dinner ?? 0;
                const bfastCnt = daySlots.breakfast ?? 0;
                const hasBfast = sub.basePlan === 'full' || Boolean(sub.hasBreakfastAddon);
                const trackMonthKey = trackingDate.slice(0, 7);
                const monthSpecialEdits = sub.monthlySpecialEdits?.[trackMonthKey] ?? 0;
                const isExpiredSub = sub.status !== 'active' || Boolean(sub.isExpiredByValidity);

                const lunchLocked =
                  lunchCnt > 0 && slotTs.lunch && !isWithinDeliveredEditWindow(slotTs.lunch).editable;
                const dinnerLocked =
                  dinnerCnt > 0 && slotTs.dinner && !isWithinDeliveredEditWindow(slotTs.dinner).editable;
                const bfastLocked =
                  bfastCnt > 0 &&
                  slotTs.breakfast &&
                  !isWithinDeliveredEditWindow(slotTs.breakfast).editable;

                return (
                  <View key={sub.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.custName}>{sub.customerName || 'Subscriber'}</Text>
                        <Text style={styles.metaText}>
                          {sub.planName} • {sub.status.toUpperCase()} •{' '}
                          {sub.isOffline ? 'Offline/Cash' : 'Online'}
                          {sub.validityDays ? ` • ${sub.validityDays}d` : ''}
                        </Text>
                      </View>
                      {!!sub.customerPhone && (
                        <TouchableOpacity
                          onPress={() =>
                            Linking.openURL(`tel:${sub.customerPhone!.replace(/\s+/g, '')}`).catch(
                              () => {}
                            )
                          }
                          style={styles.callIconBtn}
                        >
                          <Ionicons name="call" size={18} color={COLORS.green} />
                        </TouchableOpacity>
                      )}
                    </View>

                    <Text style={styles.addrText}>
                      {sub.sector ? `${sub.sector} — ` : ''}
                      {sub.address || 'No address saved'}
                    </Text>

                    <View style={styles.subStats}>
                      <Text style={styles.statText}>
                        Used:{' '}
                        <Text style={styles.statBold}>
                          {sub.usedMeals}/{sub.totalMeals}
                        </Text>
                        {' • '}Left:{' '}
                        <Text style={[styles.statBold, { color: COLORS.green }]}>
                          {sub.remainingMeals}
                        </Text>
                      </Text>
                      <Text style={styles.statText}>
                        Skip: <Text style={styles.statBold}>{sub.skippedMeals}</Text> • Days Left:{' '}
                        <Text style={styles.statBold}>{sub.daysRemaining}</Text>
                      </Text>
                    </View>
                    <Text style={styles.datesLine}>
                      Validity: {sub.startDate} to {sub.endDate} • Shifts/Extra ({trackMonthKey}):{' '}
                      {monthSpecialEdits}/4
                    </Text>

                    {/* Separate Lunch / Dinner / Breakfast Live Tick & Count Controls (2h Lock aware) */}
                    {!isExpiredSub && (
                      <View style={styles.slotBoxRow}>
                        {hasBfast && (
                          <View style={styles.slotPill}>
                            <TouchableOpacity
                              disabled={Boolean(bfastLocked) || busyKey === `${sub.externalSubId}:breakfast`}
                              onPress={() =>
                                handleSubSlotCountChange(sub, 'breakfast', bfastCnt > 0 ? 0 : 1)
                              }
                            >
                              <Text style={styles.slotTitle}>
                                Bfast {bfastLocked ? '🔒' : ''}
                              </Text>
                            </TouchableOpacity>
                            <View style={styles.slotStepRow}>
                              <TouchableOpacity
                                disabled={Boolean(bfastLocked) || bfastCnt <= 0}
                                onPress={() => handleSubSlotCountChange(sub, 'breakfast', bfastCnt - 1)}
                                style={styles.slotMiniBtn}
                              >
                                <Text style={styles.slotMiniTxt}>-</Text>
                              </TouchableOpacity>
                              <Text style={styles.slotValTxt}>{bfastCnt}</Text>
                              <TouchableOpacity
                                disabled={Boolean(bfastLocked)}
                                onPress={() => handleSubSlotCountChange(sub, 'breakfast', bfastCnt + 1)}
                                style={styles.slotMiniBtn}
                              >
                                <Text style={styles.slotMiniTxt}>+</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}

                        <View style={styles.slotPill}>
                          <TouchableOpacity
                            disabled={Boolean(lunchLocked) || busyKey === `${sub.externalSubId}:lunch`}
                            onPress={() => handleSubSlotCountChange(sub, 'lunch', lunchCnt > 0 ? 0 : 1)}
                          >
                            <Text style={styles.slotTitle}>
                              Lunch {lunchLocked ? '🔒' : ''}
                            </Text>
                          </TouchableOpacity>
                          <View style={styles.slotStepRow}>
                            <TouchableOpacity
                              disabled={Boolean(lunchLocked) || lunchCnt <= 0}
                              onPress={() => handleSubSlotCountChange(sub, 'lunch', lunchCnt - 1)}
                              style={styles.slotMiniBtn}
                            >
                              <Text style={styles.slotMiniTxt}>-</Text>
                            </TouchableOpacity>
                            <Text style={styles.slotValTxt}>{lunchCnt}</Text>
                            <TouchableOpacity
                              disabled={Boolean(lunchLocked)}
                              onPress={() => handleSubSlotCountChange(sub, 'lunch', lunchCnt + 1)}
                              style={styles.slotMiniBtn}
                            >
                              <Text style={styles.slotMiniTxt}>+</Text>
                            </TouchableOpacity>
                          </View>
                        </View>

                        <View style={styles.slotPill}>
                          <TouchableOpacity
                            disabled={Boolean(dinnerLocked) || busyKey === `${sub.externalSubId}:dinner`}
                            onPress={() =>
                              handleSubSlotCountChange(sub, 'dinner', dinnerCnt > 0 ? 0 : 1)
                            }
                          >
                            <Text style={styles.slotTitle}>
                              Dinner {dinnerLocked ? '🔒' : ''}
                            </Text>
                          </TouchableOpacity>
                          <View style={styles.slotStepRow}>
                            <TouchableOpacity
                              disabled={Boolean(dinnerLocked) || dinnerCnt <= 0}
                              onPress={() => handleSubSlotCountChange(sub, 'dinner', dinnerCnt - 1)}
                              style={styles.slotMiniBtn}
                            >
                              <Text style={styles.slotMiniTxt}>-</Text>
                            </TouchableOpacity>
                            <Text style={styles.slotValTxt}>{dinnerCnt}</Text>
                            <TouchableOpacity
                              disabled={Boolean(dinnerLocked)}
                              onPress={() => handleSubSlotCountChange(sub, 'dinner', dinnerCnt + 1)}
                              style={styles.slotMiniBtn}
                            >
                              <Text style={styles.slotMiniTxt}>+</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>
                    )}

                    <View style={styles.subActions}>
                      <TouchableOpacity
                        onPress={() => setCalendarSub(sub)}
                        style={styles.actionPillAccent}
                      >
                        <Text style={styles.actionPillAccentText}>Calendar</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => setEditingSub(sub)}
                        style={styles.actionPill}
                      >
                        <Text style={styles.actionPillText}>Edit</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => setCustomLogSub(sub)}
                        style={styles.actionPill}
                      >
                        <Text style={styles.actionPillText}>Log Custom</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => setSkipSub(sub)}
                        style={styles.actionPill}
                      >
                        <Text style={styles.actionPillText}>Leave/Skip</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => setLogSub(sub)}
                        style={styles.actionPill}
                      >
                        <Text style={styles.actionPillText}>Logs</Text>
                      </TouchableOpacity>

                      {sub.status === 'active' ? (
                        <TouchableOpacity
                          onPress={() =>
                            handleSubAction(sub, { status: 'paused' }, 'Pause this subscription?')
                          }
                          style={styles.actionPillWarn}
                        >
                          <Text style={styles.actionPillWarnText}>Pause</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() =>
                            handleSubAction(
                              sub,
                              { status: 'active' },
                              'Activate/Resume this subscription?'
                            )
                          }
                          style={styles.actionPillGreen}
                        >
                          <Text style={styles.actionPillGreenText}>
                            {sub.status === 'paused' ? 'Resume' : 'Activate'}
                          </Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        onPress={() => handleRenew(sub)}
                        style={styles.actionPillGreen}
                      >
                        <Text style={styles.actionPillGreenText}>Renew</Text>
                      </TouchableOpacity>

                      {sub.status !== 'cancelled' && (
                        <TouchableOpacity
                          onPress={() =>
                            handleSubAction(
                              sub,
                              { status: 'cancelled' },
                              'Cancel this subscription?'
                            )
                          }
                          style={styles.actionPillRed}
                        >
                          <Text style={styles.actionPillRedText}>Cancel</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ── 3. SUBSCRIPTION REQUESTS ── */}
        {section === 'requests' && (
          <View>
            {requests.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>No subscription requests found.</Text>
              </View>
            ) : (
              requests.map((r) => (
                <View key={r.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.custName}>{r.customerName}</Text>
                      <Text style={styles.metaText}>
                        {r.customerPhone} • {r.planName}
                      </Text>
                    </View>
                    <View style={styles.statusTag}>
                      <Text style={styles.statusTagText}>{r.status.toUpperCase()}</Text>
                    </View>
                  </View>
                  <Text style={styles.addrText}>
                    {r.sector} — {r.address}
                  </Text>
                  {!!r.utr && <Text style={styles.datesLine}>UTR / Ref: {r.utr}</Text>}
                  {!!r.notes && (
                    <View style={styles.noteBox}>
                      <Text style={styles.noteBoxText}>{r.notes}</Text>
                    </View>
                  )}

                  {r.status === 'pending' && (
                    <View style={styles.reqActions}>
                      <TouchableOpacity
                        disabled={busyKey === r.externalReqId}
                        onPress={() => handleRequestAction(r, 'approve')}
                        style={styles.approveBtn}
                      >
                        <Text style={styles.approveBtnText}>APPROVE & ACTIVATE</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={busyKey === r.externalReqId}
                        onPress={() => handleRequestAction(r, 'reject')}
                        style={styles.rejectBtn}
                      >
                        <Text style={styles.rejectBtnText}>REJECT</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              ))
            )}
          </View>
        )}

        {/* ── 4. WEBSITE PLANS SETUP ── */}
        {section === 'plans' && (
          <View>
            <View style={styles.planTopRow}>
              <Text style={[styles.subHint, { flex: 1, marginBottom: 0 }]}>
                Live Website Plans (add, edit, hide or remove — syncs to website).
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setEditingPlan(null);
                  setPlanEditorOpen(true);
                }}
                style={styles.addOfflineBtn}
              >
                <Ionicons name="add" size={16} color={COLORS.white} />
                <Text style={styles.addOfflineText}>Add Plan</Text>
              </TouchableOpacity>
            </View>
            {plans.map((p, idx) => (
              <View key={p.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.custName}>{p.name}</Text>
                    <Text style={styles.metaText}>
                      Rs {p.price} • {p.durationLabel} • {p.totalMeals} Meals • {p.validityDays}d Validity
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleTogglePlan(idx)}
                    style={[
                      styles.planToggle,
                      { backgroundColor: p.isActive ? COLORS.greenSoft : COLORS.redSoft },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '800',
                        color: p.isActive ? COLORS.green : COLORS.red,
                      }}
                    >
                      {p.isActive ? 'ACTIVE' : 'DISABLED'}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.subActions}>
                  <TouchableOpacity
                    onPress={() => {
                      setEditingPlan(p);
                      setPlanEditorOpen(true);
                    }}
                    style={styles.actionPill}
                  >
                    <Text style={styles.actionPillText}>Edit Plan</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDeletePlan(idx)}
                    style={styles.actionPillRed}
                  >
                    <Text style={styles.actionPillRedText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <SubscriberCalendarModal
        sub={calendarSub}
        onClose={() => setCalendarSub(null)}
        onUpdated={refreshAll}
      />
      <LogCustomDeliveryModal
        sub={customLogSub}
        defaultDate={trackingDate}
        onClose={() => setCustomLogSub(null)}
        onSaved={refreshAll}
      />
      <PlanEditorModal
        visible={planEditorOpen}
        plan={editingPlan}
        onClose={() => setPlanEditorOpen(false)}
        onSavePlan={handleSavePlan}
      />
      <EditSubscriberModal
        sub={editingSub}
        onClose={() => setEditingSub(null)}
        onSaved={refreshAll}
      />
      <MultiDaySkipModal
        sub={skipSub}
        defaultStartDate={trackingDate}
        onClose={() => setSkipSub(null)}
        onSaved={refreshAll}
      />
      <OfflineSubscriberModal
        visible={offlineModalOpen}
        defaultDate={trackingDate}
        plans={plans}
        onClose={() => setOfflineModalOpen(false)}
        onSaved={refreshAll}
      />
      <DeliveryLogModal sub={logSub} onClose={() => setLogSub(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  topBar: {
    backgroundColor: COLORS.surface,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  pageTitle: { fontSize: 22, fontWeight: '900', color: COLORS.textPrimary },
  addOfflineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  addOfflineText: { color: COLORS.white, fontSize: 12.5, fontWeight: '800' },
  subTabsRow: { paddingHorizontal: 16, gap: 8 },
  subTab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  subTabActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  subTabText: { fontSize: 13, fontWeight: '800', color: COLORS.textSecondary },
  subTabTextActive: { color: COLORS.white },
  content: { padding: 16, paddingBottom: 30 },
  errBox: {
    backgroundColor: COLORS.redSoft,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    marginBottom: 12,
  },
  errText: { fontSize: 13, fontWeight: '700', color: COLORS.red },
  controlsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  smallLabel: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted, marginBottom: 6 },
  rowGap: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  dateInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  todayBtn: {
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 14,
    borderRadius: RADII.sm,
    justifyContent: 'center',
  },
  todayBtnText: { fontSize: 13, fontWeight: '800', color: COLORS.accentDark },
  chipRow: { flexDirection: 'row', gap: 7, marginBottom: 10, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  emailRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  emailBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: '#FDBA74',
    paddingVertical: 10,
    borderRadius: RADII.sm,
  },
  emailBtnText: { fontSize: 12.5, fontWeight: '800', color: COLORS.accentDark },
  menuMsg: { marginTop: 8, fontSize: 12.5, fontWeight: '700', color: COLORS.green },
  thaliSection: { marginBottom: 14 },
  subHeading: { fontSize: 16, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 8 },
  subHint: { fontSize: 12.5, color: COLORS.textMuted, marginBottom: 10 },
  thaliCard: {
    backgroundColor: '#FFF8EB',
    borderWidth: 1,
    borderColor: '#F3DFC1',
    borderRadius: RADII.md,
    padding: 12,
    marginBottom: 8,
  },
  thaliTitle: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  thaliBody: { fontSize: 13, color: COLORS.textSecondary, marginTop: 2 },
  noteLine: { fontSize: 12.5, fontWeight: '700', color: COLORS.amber, marginTop: 3 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  custName: { fontSize: 17, fontWeight: '800', color: COLORS.textPrimary },
  metaText: { fontSize: 12.5, fontWeight: '600', color: COLORS.textMuted, marginTop: 2 },
  statusTag: {
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  statusTagText: { fontSize: 10.5, fontWeight: '800', color: COLORS.textPrimary },
  addrText: { fontSize: 13.5, color: COLORS.textSecondary, marginTop: 6, lineHeight: 19 },
  menuLine: { fontSize: 13, fontWeight: '700', color: COLORS.accentDark, marginTop: 4 },
  noteBox: {
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.sm,
    padding: 8,
    marginTop: 6,
  },
  noteBoxText: { fontSize: 12.5, fontWeight: '700', color: '#78350F' },
  mealActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 8 },
  stepVal: { paddingHorizontal: 8, fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  skipMiniBtn: {
    backgroundColor: COLORS.amberBg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.sm,
  },
  skipMiniText: { fontSize: 12.5, fontWeight: '800', color: COLORS.amber },
  delivMiniBtn: {
    flex: 1,
    backgroundColor: COLORS.green,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  delivMiniText: { fontSize: 13, fontWeight: '800', color: COLORS.white },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    minHeight: 44,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14.5, color: COLORS.textPrimary },
  callIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  statText: { fontSize: 13, color: COLORS.textMuted },
  statBold: { fontWeight: '800', color: COLORS.textPrimary },
  datesLine: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  subActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  actionPill: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  actionPillText: { fontSize: 12, fontWeight: '800', color: COLORS.textPrimary },
  actionPillWarn: { backgroundColor: COLORS.amberBg, paddingHorizontal: 11, paddingVertical: 7, borderRadius: RADII.pill },
  actionPillWarnText: { fontSize: 12, fontWeight: '800', color: COLORS.amber },
  actionPillGreen: { backgroundColor: COLORS.greenSoft, paddingHorizontal: 11, paddingVertical: 7, borderRadius: RADII.pill },
  actionPillGreenText: { fontSize: 12, fontWeight: '800', color: COLORS.green },
  actionPillRed: { backgroundColor: COLORS.redSoft, paddingHorizontal: 11, paddingVertical: 7, borderRadius: RADII.pill },
  actionPillRedText: { fontSize: 12, fontWeight: '800', color: COLORS.red },
  reqActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  approveBtn: {
    flex: 2,
    backgroundColor: COLORS.green,
    minHeight: 44,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '800' },
  rejectBtn: {
    flex: 1,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: COLORS.red,
    minHeight: 44,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: { color: COLORS.red, fontSize: 13, fontWeight: '800' },
  planToggle: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADII.pill },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyText: { fontSize: 14, color: COLORS.textMuted, textAlign: 'center' },
  slotBoxRow: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  slotPill: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
  },
  slotTitle: { fontSize: 11.5, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 4 },
  slotStepRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  slotMiniBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotMiniTxt: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  slotValTxt: { fontSize: 13, fontWeight: '800', color: COLORS.accentDark },
  actionPillAccent: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: '#FDBA74',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  actionPillAccentText: { fontSize: 12, fontWeight: '800', color: COLORS.accentDark },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
});
