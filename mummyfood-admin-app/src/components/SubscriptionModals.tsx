import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme/theme';
import {
  SubscriberCalendarDay,
  SubscriberCalendarResponse,
  Subscription,
  SubscriptionPlan,
} from '../types/order';
import { apiRequest } from '../services/apiClient';
import { formatISTDateTime, isWithinDeliveredEditWindow } from '../utils/formatters';

export function EditSubscriberModal({
  sub,
  onClose,
  onSaved,
}: {
  sub: Subscription | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!sub) return;
    setForm({
      customerName: sub.customerName || '',
      customerEmail: sub.customerEmail || '',
      customerPhone: sub.customerPhone || '',
      address: sub.address || '',
      sector: sub.sector || '',
      landmark: sub.landmark || '',
      planName: sub.planName || '',
      startDate: sub.startDate || '',
      endDate: sub.endDate || '',
      validityDays: String(sub.validityDays ?? 30),
      deliveryTime: sub.deliveryTime || '',
      deliveryPreference: sub.deliveryPreference || 'gate',
      totalMeals: String(sub.totalMeals ?? 0),
      usedMeals: String(sub.usedMeals ?? 0),
      status: sub.status || 'active',
    });
    setErr(null);
  }, [sub]);

  if (!sub) return null;

  const handleSave = async () => {
    setSaving(true);
    setErr(null);
    try {
      await apiRequest(`/api/subscriptions/${sub.externalSubId}`, {
        method: 'PATCH',
        body: {
          updates: {
            customerName: form.customerName.trim(),
            customerEmail: form.customerEmail.trim(),
            customerPhone: form.customerPhone.trim(),
            address: form.address.trim(),
            sector: form.sector.trim(),
            landmark: form.landmark.trim(),
            planName: form.planName.trim(),
            startDate: form.startDate.trim(),
            endDate: form.endDate.trim(),
            validityDays: Number(form.validityDays || 30),
            deliveryTime: form.deliveryTime.trim() || undefined,
            deliveryPreference: form.deliveryPreference.trim() || 'gate',
            totalMeals: Number(form.totalMeals || 0),
            usedMeals: Number(form.usedMeals || 0),
            status: form.status,
          },
        },
      });
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Failed to update subscriber.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={!!sub} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Edit Subscriber & Plan</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 460 }}>
            {!!err && <Text style={styles.errText}>{err}</Text>}
            {[
              ['customerName', 'Customer Name'],
              ['customerPhone', 'Phone'],
              ['customerEmail', 'Email'],
              ['sector', 'Noida Sector'],
              ['address', 'Delivery Address'],
              ['landmark', 'Landmark'],
              ['planName', 'Plan Name'],
              ['startDate', 'Start Date (YYYY-MM-DD)'],
              ['endDate', 'End / Renewal Date (YYYY-MM-DD)'],
              ['validityDays', 'Validity Days'],
              ['deliveryTime', 'Preferred Delivery Time'],
              ['deliveryPreference', 'Delivery Preference (gate / doorstep)'],
              ['totalMeals', 'Total Meals'],
              ['usedMeals', 'Used Meals'],
            ].map(([key, label]) => (
              <View key={key} style={styles.field}>
                <Text style={styles.label}>{label}</Text>
                <TextInput
                  value={form[key] ?? ''}
                  onChangeText={(v) => setForm((p) => ({ ...p, [key]: v }))}
                  style={styles.input}
                />
              </View>
            ))}
            <Text style={styles.label}>Status</Text>
            <View style={styles.chipRow}>
              {(['active', 'paused', 'expired', 'cancelled'] as const).map((st) => (
                <TouchableOpacity
                  key={st}
                  onPress={() => setForm((p) => ({ ...p, status: st }))}
                  style={[styles.chip, form.status === st && styles.chipActive]}
                >
                  <Text style={[styles.chipText, form.status === st && styles.chipTextActive]}>
                    {st.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
          <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.primaryBtn}>
            {saving ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.primaryBtnText}>Save Changes to Website</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export function MultiDaySkipModal({
  sub,
  defaultStartDate,
  onClose,
  onSaved,
}: {
  sub: Subscription | null;
  defaultStartDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [days, setDays] = useState('5');
  const [mealType, setMealType] = useState<'all' | 'lunch' | 'dinner'>('all');
  const [reason, setReason] = useState('Customer requested leave');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setStartDate(defaultStartDate);
    setErr(null);
  }, [sub, defaultStartDate]);

  if (!sub) return null;

  const submit = async () => {
    setSaving(true);
    setErr(null);
    try {
      await apiRequest(`/api/subscriptions/${sub.externalSubId}/skip`, {
        method: 'POST',
        body: { startDate, days: Number(days || 1), mealType, reason },
      });
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Failed to record leave.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={!!sub} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdropCenter}>
        <View style={styles.dialog}>
          <Text style={styles.sheetTitle}>Log Customer Leave / Skip</Text>
          <Text style={styles.subHint}>
            {sub.customerName || 'Subscriber'} • Skipped meals are NOT deducted from balance.
          </Text>
          {!!err && <Text style={styles.errText}>{err}</Text>}

          <Text style={styles.label}>Start Date (YYYY-MM-DD)</Text>
          <TextInput value={startDate} onChangeText={setStartDate} style={styles.input} />

          <Text style={styles.label}>Number of Days (1–30)</Text>
          <TextInput
            value={days}
            onChangeText={setDays}
            keyboardType="number-pad"
            style={styles.input}
          />

          <Text style={styles.label}>Meal Slot</Text>
          <View style={styles.chipRow}>
            {(['all', 'lunch', 'dinner'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setMealType(m)}
                style={[styles.chip, mealType === m && styles.chipActive]}
              >
                <Text style={[styles.chipText, mealType === m && styles.chipTextActive]}>
                  {m.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Reason</Text>
          <TextInput value={reason} onChangeText={setReason} style={styles.input} />

          <View style={styles.rowBtns}>
            <TouchableOpacity onPress={onClose} style={styles.secBtn}>
              <Text style={styles.secBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={submit} disabled={saving} style={styles.primaryBtnFlex}>
              {saving ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.primaryBtnText}>Record Leave</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function OfflineSubscriberModal({
  visible,
  defaultDate,
  plans,
  onClose,
  onSaved,
}: {
  visible: boolean;
  defaultDate: string;
  plans: SubscriptionPlan[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [basePlan, setBasePlan] = useState('lunch');
  const [hasBreakfastAddon, setHasBreakfastAddon] = useState(false);
  const [startDate, setStartDate] = useState(defaultDate);
  const [sector, setSector] = useState('106');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!visible) return null;

  const submit = async () => {
    setSaving(true);
    setErr(null);
    try {
      await apiRequest('/api/subscriptions/offline', {
        method: 'POST',
        body: {
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || undefined,
          basePlan,
          hasBreakfastAddon,
          startDate,
          sector: sector.trim(),
          address: address.trim(),
          paymentMethod,
          paymentStatus: 'paid',
          notes: notes.trim() || undefined,
        },
      });
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Failed to add offline subscriber.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Add Offline Subscriber</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 460 }}>
            {!!err && <Text style={styles.errText}>{err}</Text>}

            <Text style={styles.label}>Customer Name *</Text>
            <TextInput value={customerName} onChangeText={setCustomerName} style={styles.input} />

            <Text style={styles.label}>Phone Number *</Text>
            <TextInput
              value={customerPhone}
              onChangeText={setCustomerPhone}
              keyboardType="phone-pad"
              style={styles.input}
            />

            <Text style={styles.label}>Email (Optional)</Text>
            <TextInput
              value={customerEmail}
              onChangeText={setCustomerEmail}
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>Select Plan *</Text>
            <View style={styles.chipRow}>
              {[
                { key: 'basic', label: 'Basic (12 Meals)' },
                { key: 'lunch', label: 'Lunch' },
                { key: 'dinner', label: 'Dinner' },
                { key: 'lunch_and_dinner', label: 'Lunch + Dinner' },
                { key: 'full', label: 'Complete' },
              ].map((p) => (
                <TouchableOpacity
                  key={p.key}
                  onPress={() => setBasePlan(p.key)}
                  style={[styles.chip, basePlan === p.key && styles.chipActive]}
                >
                  <Text style={[styles.chipText, basePlan === p.key && styles.chipTextActive]}>
                    {p.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {plans.length > 0 && (
              <Text style={styles.subHint}>
                Active website plans synced: {plans.map((p) => p.name).join(', ')}
              </Text>
            )}

            {basePlan !== 'full' && basePlan !== 'basic' && (
              <View style={styles.switchRow}>
                <Text style={styles.label}>Add Breakfast Add-on</Text>
                <Switch value={hasBreakfastAddon} onValueChange={setHasBreakfastAddon} />
              </View>
            )}

            <Text style={styles.label}>Start Date (YYYY-MM-DD) *</Text>
            <TextInput value={startDate} onChangeText={setStartDate} style={styles.input} />

            <Text style={styles.label}>Noida Sector *</Text>
            <TextInput value={sector} onChangeText={setSector} style={styles.input} />

            <Text style={styles.label}>Full Delivery Address *</Text>
            <TextInput value={address} onChangeText={setAddress} style={styles.input} />

            <Text style={styles.label}>Payment Method</Text>
            <TextInput value={paymentMethod} onChangeText={setPaymentMethod} style={styles.input} />

            <Text style={styles.label}>Special Notes</Text>
            <TextInput value={notes} onChangeText={setNotes} style={styles.input} />
          </ScrollView>

          <TouchableOpacity onPress={submit} disabled={saving} style={styles.primaryBtn}>
            {saving ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.primaryBtnText}>Create Subscriber on Website</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export function DeliveryLogModal({
  sub,
  onClose,
}: {
  sub: Subscription | null;
  onClose: () => void;
}) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!sub) return;
    setLoading(true);
    apiRequest<{ deliveries: any[] }>(`/api/subscriptions/${sub.externalSubId}/deliveries`)
      .then((res) => setLogs(res.deliveries || []))
      .catch(() => setLogs([]))
      .finally(() => setLoading(false));
  }, [sub]);

  if (!sub) return null;

  return (
    <Modal visible={!!sub} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Delivery Log • {sub.customerName}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          {loading ? (
            <ActivityIndicator size="large" color={COLORS.accent} style={{ marginVertical: 24 }} />
          ) : logs.length === 0 ? (
            <Text style={styles.subHint}>No meal deliveries logged yet.</Text>
          ) : (
            <ScrollView style={{ maxHeight: 380 }}>
              {logs.map((d) => (
                <View key={d.id} style={styles.logRow}>
                  <Text style={styles.logTitle}>
                    {d.date} • {(d.mealType || 'meal').toUpperCase()} ({d.quantity || 1}x) —{' '}
                    {(d.status || '').toUpperCase()}
                  </Text>
                  {!!d.notes && <Text style={styles.logNote}>{d.notes}</Text>}
                  {!!d.loggedAt && (
                    <Text style={styles.logTime}>{formatISTDateTime(d.loggedAt)}</Text>
                  )}
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function SubscriberCalendarModal({
  sub,
  onClose,
  onUpdated,
}: {
  sub: Subscription | null;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [calendar, setCalendar] = useState<SubscriberCalendarResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<SubscriberCalendarDay | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busySlot, setBusySlot] = useState<string | null>(null);

  useEffect(() => {
    if (!sub) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const anchor = sub.endDate && sub.endDate < todayStr ? sub.endDate : todayStr;
    const [ay, am] = anchor.split('-').map(Number);
    setYear(ay || new Date().getFullYear());
    setMonth(am || new Date().getMonth() + 1);
    setSelectedDay(null);
    setErr(null);
  }, [sub]);

  const loadCalendar = async (targetY: number, targetM: number) => {
    if (!sub) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await apiRequest<SubscriberCalendarResponse>(
        `/api/subscriptions/${sub.externalSubId}/calendar?year=${targetY}&month=${targetM}`
      );
      setCalendar(res);
      const todayMatch = res.days.find((d) => d.isToday) || res.days.find((d) => d.withinValidity) || null;
      setSelectedDay(todayMatch);
    } catch (e: any) {
      setErr(e?.message || 'Unable to load subscription calendar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sub) loadCalendar(year, month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, year, month]);

  if (!sub) return null;

  const shiftMonth = (delta: number) => {
    let nextM = month + delta;
    let nextY = year;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setYear(nextY);
    setMonth(nextM);
  };

  const handleSetDaySlot = async (
    date: string,
    mealType: 'breakfast' | 'lunch' | 'dinner',
    count: number
  ) => {
    setBusySlot(`${date}:${mealType}`);
    setErr(null);
    try {
      await apiRequest('/api/subscriptions/daily-orders/slot-count', {
        method: 'POST',
        body: {
          subscriptionId: sub.externalSubId,
          userId: sub.externalUserId,
          date,
          mealType,
          count: Math.max(0, Math.min(20, count)),
        },
      });
      await loadCalendar(year, month);
      onUpdated();
    } catch (e: any) {
      setErr(e?.message || 'Failed to update meal count.');
    } finally {
      setBusySlot(null);
    }
  };

  const subInfo = calendar?.subscription;
  const paddingCells = Array.from({ length: calendar?.firstDayOfWeek || 0 });
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const specialEdits = subInfo?.monthlySpecialEdits?.[monthKey] ?? 0;

  return (
    <Modal visible={!!sub} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { maxHeight: '92%' }]}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>Meal Calendar &amp; Validity</Text>
              <Text style={styles.subHint}>
                {sub.customerName || 'Subscriber'} • {sub.planName}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Validity + Meals Summary */}
            <View style={styles.calSummaryCard}>
              <Text style={styles.calSummaryLine}>
                Validity: <Text style={{ fontWeight: '800' }}>{sub.startDate} to {sub.endDate}</Text>
                {sub.validityDays ? ` (${sub.validityDays}d)` : ''}
              </Text>
              <Text style={styles.calSummaryLine}>
                Used: <Text style={{ fontWeight: '800' }}>{subInfo?.usedMeals ?? sub.usedMeals}/{subInfo?.totalMeals ?? sub.totalMeals}</Text>
                {' '}• Left: <Text style={{ fontWeight: '800', color: COLORS.green }}>{subInfo?.remainingMeals ?? sub.remainingMeals}</Text>
                {' '}• Skip: <Text style={{ fontWeight: '800', color: COLORS.amber }}>{subInfo?.skippedMeals ?? sub.skippedMeals}</Text>
              </Text>
              <Text style={styles.calSummaryLine}>
                Status:{' '}
                <Text style={{ fontWeight: '800', color: subInfo?.status === 'active' ? COLORS.green : COLORS.red }}>
                  {(subInfo?.status || sub.status).toUpperCase()}
                </Text>
                {' '}• Shifts/Extra ({monthKey}): {specialEdits}/4
              </Text>
            </View>

            {/* Month Navigator */}
            <View style={styles.calMonthNav}>
              <TouchableOpacity onPress={() => shiftMonth(-1)} style={styles.calNavBtn}>
                <Ionicons name="chevron-back" size={18} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <Text style={styles.calMonthTitle}>
                {MONTH_NAMES[month - 1]} {year}
              </Text>
              <TouchableOpacity onPress={() => shiftMonth(1)} style={styles.calNavBtn}>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            {!!err && <Text style={styles.errText}>{err}</Text>}

            {/* Legend */}
            <View style={styles.legendRow}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.green }]} />
                <Text style={styles.legendText}>Delivered</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.amber }]} />
                <Text style={styles.legendText}>Skipped/Leave</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.accent }]} />
                <Text style={styles.legendText}>Valid Window</Text>
              </View>
            </View>

            {loading ? (
              <ActivityIndicator size="large" color={COLORS.accent} style={{ marginVertical: 24 }} />
            ) : (
              <>
                {/* Weekday Header */}
                <View style={styles.calGrid}>
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <Text key={d} style={styles.calWeekday}>
                      {d}
                    </Text>
                  ))}
                  {paddingCells.map((_, i) => (
                    <View key={`pad-${i}`} style={styles.calCellEmpty} />
                  ))}
                  {(calendar?.days || []).map((day) => {
                    const totalDeliv = day.slots.breakfast + day.slots.lunch + day.slots.dinner;
                    const hasSkip = day.skippedSlots.length > 0;
                    const isSelected = selectedDay?.date === day.date;
                    return (
                      <TouchableOpacity
                        key={day.date}
                        onPress={() => setSelectedDay(day)}
                        style={[
                          styles.calCell,
                          day.withinValidity && styles.calCellValid,
                          totalDeliv > 0 && styles.calCellDelivered,
                          hasSkip && totalDeliv === 0 && styles.calCellSkipped,
                          day.isToday && styles.calCellToday,
                          isSelected && styles.calCellSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.calDayNum,
                            !day.withinValidity && { color: COLORS.textMuted },
                            isSelected && { color: COLORS.accentDark },
                          ]}
                        >
                          {day.dayNumber}
                        </Text>
                        <Text style={styles.calCellTag} numberOfLines={1}>
                          {totalDeliv > 0
                            ? `${day.slots.lunch > 0 ? `L${day.slots.lunch}` : ''}${day.slots.dinner > 0 ? `D${day.slots.dinner}` : ''}${day.slots.breakfast > 0 ? `B${day.slots.breakfast}` : ''}`
                            : hasSkip
                              ? 'SKIP'
                              : day.withinValidity
                                ? '•'
                                : ''}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Selected Day Breakdown & Direct Tick Controls */}
                {selectedDay && (
                  <View style={styles.calDayDetail}>
                    <Text style={styles.calDayTitle}>
                      {selectedDay.date} {selectedDay.isToday ? '(Today)' : ''}{' '}
                      {selectedDay.withinValidity ? '• Within Validity' : '• Outside Plan Dates'}
                    </Text>

                    {selectedDay.skippedSlots.length > 0 && (
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: COLORS.amber, marginTop: 4 }}>
                        Skipped / Leave: {selectedDay.skippedSlots.join(', ').toUpperCase()}
                      </Text>
                    )}

                    <View style={styles.calSlotsRow}>
                      {(['lunch', 'dinner', 'breakfast'] as const).map((slot) => {
                        const cnt = selectedDay.slots[slot];
                        const ts = selectedDay.timestamps[slot];
                        const lockInfo = cnt > 0 && ts ? isWithinDeliveredEditWindow(ts) : { editable: true, minutesLeft: 120 };
                        const disabled =
                          busySlot === `${selectedDay.date}:${slot}` ||
                          !lockInfo.editable ||
                          subInfo?.status !== 'active';
                        return (
                          <View key={slot} style={styles.calSlotPill}>
                            <Text style={styles.calSlotLabel}>
                              {slot.toUpperCase()} {!lockInfo.editable ? '🔒' : ''}
                            </Text>
                            <View style={styles.calSlotBtns}>
                              <TouchableOpacity
                                disabled={disabled || cnt <= 0}
                                onPress={() => handleSetDaySlot(selectedDay.date, slot, cnt - 1)}
                                style={styles.miniStepBtn}
                              >
                                <Text style={styles.miniStepTxt}>-</Text>
                              </TouchableOpacity>
                              <Text style={styles.calSlotCount}>{cnt}x</Text>
                              <TouchableOpacity
                                disabled={disabled}
                                onPress={() => handleSetDaySlot(selectedDay.date, slot, cnt + 1)}
                                style={styles.miniStepBtn}
                              >
                                <Text style={styles.miniStepTxt}>+</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>

                    {selectedDay.logs.length > 0 && (
                      <View style={{ marginTop: 8 }}>
                        {selectedDay.logs.map((l, idx) => (
                          <Text key={idx} style={styles.logNote}>
                            • {l.mealType.toUpperCase()} ({l.quantity}x) — {l.status.toUpperCase()}
                            {l.notes ? ` (${l.notes})` : ''}
                          </Text>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function LogCustomDeliveryModal({
  sub,
  defaultDate,
  onClose,
  onSaved,
}: {
  sub: Subscription | null;
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(defaultDate);
  const [mealType, setMealType] = useState<'lunch' | 'dinner' | 'breakfast' | 'all'>('lunch');
  const [status, setStatus] = useState<'delivered' | 'skipped'>('delivered');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!sub) return;
    setDate(defaultDate);
    setNotifyCustomer(Boolean(sub.customerEmail));
    setErr(null);
  }, [sub, defaultDate]);

  if (!sub) return null;

  const submit = async () => {
    setSaving(true);
    setErr(null);
    try {
      await apiRequest(`/api/subscriptions/${sub.externalSubId}/log-delivery`, {
        method: 'POST',
        body: {
          userId: sub.externalUserId,
          date,
          mealType,
          status,
          quantity: Math.max(1, Number(quantity || 1)),
          notes: notes.trim(),
          notifyCustomer,
        },
      });
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Failed to log delivery.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={!!sub} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdropCenter}>
        <View style={styles.dialog}>
          <Text style={styles.sheetTitle}>Log Custom Delivery</Text>
          <Text style={styles.subHint}>
            {sub.customerName || 'Subscriber'} • {sub.planName}
          </Text>
          {!!err && <Text style={styles.errText}>{err}</Text>}

          <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
          <TextInput value={date} onChangeText={setDate} style={styles.input} />

          <Text style={styles.label}>Meal Slot</Text>
          <View style={styles.chipRow}>
            {(['lunch', 'dinner', 'breakfast', 'all'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setMealType(m)}
                style={[styles.chip, mealType === m && styles.chipActive]}
              >
                <Text style={[styles.chipText, mealType === m && styles.chipTextActive]}>
                  {m.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Status</Text>
          <View style={styles.chipRow}>
            {(['delivered', 'skipped'] as const).map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => setStatus(st)}
                style={[styles.chip, status === st && styles.chipActive]}
              >
                <Text style={[styles.chipText, status === st && styles.chipTextActive]}>
                  {st.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Quantity</Text>
          <TextInput
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="number-pad"
            style={styles.input}
          />

          <Text style={styles.label}>Notes</Text>
          <TextInput value={notes} onChangeText={setNotes} style={styles.input} />

          <View style={styles.switchRow}>
            <Text style={styles.label}>Email Customer Notification</Text>
            <Switch value={notifyCustomer} onValueChange={setNotifyCustomer} />
          </View>

          <View style={styles.rowBtns}>
            <TouchableOpacity onPress={onClose} style={styles.secBtn}>
              <Text style={styles.secBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={submit} disabled={saving} style={styles.primaryBtnFlex}>
              {saving ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.primaryBtnText}>Save Entry</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function PlanEditorModal({
  visible,
  plan,
  onClose,
  onSavePlan,
}: {
  visible: boolean;
  plan: SubscriptionPlan | null;
  onClose: () => void;
  onSavePlan: (planData: Record<string, any>) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('1080');
  const [duration, setDuration] = useState('20 Days (12 Meals)');
  const [totalMeals, setTotalMeals] = useState('12');
  const [validityDays, setValidityDays] = useState('20');
  const [mealType, setMealType] = useState('lunch');
  const [basePlan, setBasePlan] = useState('custom');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    if (plan) {
      setName(plan.name || '');
      setPrice(String(plan.price ?? 0));
      setDuration(plan.durationLabel || plan.rawPayload?.duration || '');
      setTotalMeals(String(plan.totalMeals ?? 15));
      setValidityDays(String(plan.validityDays ?? 30));
      setMealType(plan.mealType || 'lunch');
      setBasePlan(plan.basePlan || 'custom');
      setIsActive(plan.isActive !== false);
    } else {
      setName('New Custom Plan');
      setPrice('1500');
      setDuration('30 Days (15 Meals)');
      setTotalMeals('15');
      setValidityDays('30');
      setMealType('lunch');
      setBasePlan('custom');
      setIsActive(true);
    }
    setErr(null);
  }, [visible, plan]);

  if (!visible) return null;

  const submit = async () => {
    if (!name.trim()) {
      setErr('Plan name is required.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await onSavePlan({
        ...(plan?.rawPayload || {}),
        id: plan?.externalPlanId || `plan-custom-${Date.now()}`,
        name: name.trim(),
        price: Number(price || 0),
        duration: duration.trim(),
        totalMeals: Math.max(1, Number(totalMeals || 1)),
        validityDays: Math.max(1, Number(validityDays || 1)),
        mealType,
        basePlan,
        isActive,
        isMealBased: true,
      });
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Failed to save plan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{plan ? 'Edit Plan' : 'Add New Plan'}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 450 }}>
            {!!err && <Text style={styles.errText}>{err}</Text>}
            <Text style={styles.label}>Plan Name *</Text>
            <TextInput value={name} onChangeText={setName} style={styles.input} />
            <Text style={styles.label}>Price (Rs) *</Text>
            <TextInput value={price} onChangeText={setPrice} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.label}>Duration Display Label</Text>
            <TextInput value={duration} onChangeText={setDuration} style={styles.input} />
            <Text style={styles.label}>Total Meals *</Text>
            <TextInput value={totalMeals} onChangeText={setTotalMeals} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.label}>Validity Days *</Text>
            <TextInput value={validityDays} onChangeText={setValidityDays} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.label}>Meal Type</Text>
            <View style={styles.chipRow}>
              {['lunch', 'dinner', 'both'].map((mt) => (
                <TouchableOpacity
                  key={mt}
                  onPress={() => setMealType(mt)}
                  style={[styles.chip, mealType === mt && styles.chipActive]}
                >
                  <Text style={[styles.chipText, mealType === mt && styles.chipTextActive]}>
                    {mt.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.label}>Visible on Website</Text>
              <Switch value={isActive} onValueChange={setIsActive} />
            </View>
          </ScrollView>
          <TouchableOpacity onPress={submit} disabled={saving} style={styles.primaryBtn}>
            {saving ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.primaryBtnText}>Publish Plan to Website</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(29,17,12,0.58)', justifyContent: 'flex-end' },
  backdropCenter: {
    flex: 1,
    backgroundColor: 'rgba(29,17,12,0.58)',
    justifyContent: 'center',
    padding: 18,
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    gap: 10,
  },
  dialog: { backgroundColor: COLORS.surface, borderRadius: RADII.lg, padding: 18, gap: 8 },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: 10,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary },
  subHint: { fontSize: 12.5, color: COLORS.textMuted, marginBottom: 4 },
  errText: { fontSize: 13, fontWeight: '700', color: COLORS.red, marginBottom: 6 },
  field: { marginBottom: 8 },
  label: { fontSize: 12.5, fontWeight: '700', color: COLORS.textSecondary, marginBottom: 4 },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    minHeight: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnFlex: {
    flex: 1,
    backgroundColor: COLORS.accent,
    minHeight: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 14.5, fontWeight: '800' },
  rowBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  secBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secBtnText: { fontWeight: '800', color: COLORS.textPrimary },
  logRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1EAE0' },
  logTitle: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  logNote: { fontSize: 12.5, color: COLORS.textSecondary, marginTop: 2 },
  logTime: { fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
  calSummaryCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
    marginBottom: 10,
  },
  calSummaryLine: { fontSize: 12.5, color: COLORS.textSecondary },
  calMonthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  calNavBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calMonthTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.textPrimary },
  legendRow: { flexDirection: 'row', gap: 12, marginBottom: 8, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 11.5, fontWeight: '700', color: COLORS.textMuted },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  calWeekday: {
    width: '13.2%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    marginBottom: 4,
  },
  calCellEmpty: { width: '13.2%', height: 46 },
  calCell: {
    width: '13.2%',
    height: 46,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  calCellValid: { backgroundColor: '#FFF9F0', borderColor: '#FDBA74' },
  calCellDelivered: { backgroundColor: COLORS.greenSoft, borderColor: '#86EFAC' },
  calCellSkipped: { backgroundColor: COLORS.amberBg, borderColor: '#FCD34D' },
  calCellToday: { borderWidth: 2, borderColor: COLORS.accent },
  calCellSelected: { borderWidth: 2, borderColor: COLORS.accentDark },
  calDayNum: { fontSize: 12.5, fontWeight: '800', color: COLORS.textPrimary },
  calCellTag: { fontSize: 9.5, fontWeight: '800', color: COLORS.textSecondary },
  calDayDetail: {
    marginTop: 12,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  calDayTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.textPrimary },
  calSlotsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  calSlotPill: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 8,
    alignItems: 'center',
  },
  calSlotLabel: { fontSize: 10.5, fontWeight: '800', color: COLORS.textMuted, marginBottom: 4 },
  calSlotBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniStepBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniStepTxt: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  calSlotCount: { fontSize: 13, fontWeight: '800', color: COLORS.textPrimary },
});
