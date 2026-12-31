import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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
import { ReportPreset, ReportsSummary } from '../types/order';
import { apiRequest, downloadAndShareReport } from '../services/apiClient';
import { getTodayISTKey } from '../utils/formatters';

const PRESETS: { key: ReportPreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'year', label: 'This Year' },
  { key: 'custom', label: 'Custom' },
];

export function ReportsScreen() {
  const [preset, setPreset] = useState<ReportPreset>('today');
  const [customStart, setCustomStart] = useState(getTodayISTKey());
  const [customEnd, setCustomEnd] = useState(getTodayISTKey());
  const [customOpen, setCustomOpen] = useState(false);

  const [summary, setSummary] = useState<ReportsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ preset });
      if (preset === 'custom') {
        q.set('start', customStart);
        q.set('end', customEnd);
      }
      const res = await apiRequest<ReportsSummary>(`/api/reports/summary?${q.toString()}`);
      setSummary(res);
      setErr(null);
    } catch (e: any) {
      setErr(e?.message || 'Unable to fetch PostgreSQL report.');
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const handleSelectPreset = (p: ReportPreset) => {
    setPreset(p);
    if (p === 'custom') {
      setCustomOpen(true);
    }
  };

  const handleExport = async (kind: 'excel' | 'pdf') => {
    setExporting(kind);
    try {
      const q = new URLSearchParams({ preset });
      if (preset === 'custom') {
        q.set('start', customStart);
        q.set('end', customEnd);
      }
      const rangeTag = summary?.range
        ? `${summary.range.startDateIst}_to_${summary.range.endDateIst}`
        : preset;

      if (kind === 'excel') {
        await downloadAndShareReport(
          `/api/reports/export/excel?${q.toString()}`,
          `mummyfood_orders_${rangeTag}.xlsx`,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
      } else {
        await downloadAndShareReport(
          `/api/reports/export/pdf?${q.toString()}`,
          `mummyfood_orders_${rangeTag}.pdf`,
          'application/pdf'
        );
      }
    } catch (e: any) {
      if (Platform.OS !== 'web') {
        Alert.alert('Export Failed', e?.message || 'Unable to download report.');
      }
    } finally {
      setExporting(null);
    }
  };

  const maxSectorCount = Math.max(
    1,
    ...(summary?.sectorBreakdown || []).map((s) => s.count)
  );
  const maxDirCount = Math.max(
    1,
    ...(summary?.directionBreakdown || []).map((d) => d.count)
  );

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.title}>Order & Area Reports</Text>
          {preset === 'custom' && (
            <TouchableOpacity onPress={() => setCustomOpen(true)} style={styles.editRangeBtn}>
              <Ionicons name="calendar-outline" size={15} color={COLORS.accentDark} />
              <Text style={styles.editRangeText}>Edit Dates</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          {PRESETS.map((p) => (
            <TouchableOpacity
              key={p.key}
              onPress={() => handleSelectPreset(p.key)}
              style={[styles.pill, preset === p.key && styles.pillActive]}
            >
              <Text style={[styles.pillText, preset === p.key && styles.pillTextActive]}>
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={fetchSummary} colors={[COLORS.accent]} />
        }
      >
        {!!err && (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{err}</Text>
          </View>
        )}

        {summary && (
          <Text style={styles.rangeHint}>
            PostgreSQL Permanent Records • {summary.range.startDateIst} to {summary.range.endDateIst}
          </Text>
        )}

        {/* Download Excel & PDF */}
        <View style={styles.exportRow}>
          <TouchableOpacity
            onPress={() => handleExport('excel')}
            disabled={!!exporting}
            style={styles.exportBtn}
          >
            <Ionicons name="grid-outline" size={18} color={COLORS.green} />
            <Text style={[styles.exportText, { color: COLORS.green }]}>
              {exporting === 'excel' ? 'Downloading...' : 'Download Excel'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleExport('pdf')}
            disabled={!!exporting}
            style={styles.exportBtn}
          >
            <Ionicons name="document-text-outline" size={18} color={COLORS.accentDark} />
            <Text style={styles.exportText}>
              {exporting === 'pdf' ? 'Downloading...' : 'Download PDF'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Order Volume Counts (NO revenue/sales dollars) */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>TOTAL ORDERS</Text>
            <Text style={styles.kpiVal}>{summary?.counts.totalOrders ?? 0}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>COMPLETED</Text>
            <Text style={[styles.kpiVal, { color: COLORS.green }]}>
              {summary?.counts.completedOrders ?? 0}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>ACCEPTED / ACTIVE</Text>
            <Text style={[styles.kpiVal, { color: COLORS.blue }]}>
              {summary?.counts.acceptedOrders ?? 0}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>PENDING (NEW)</Text>
            <Text style={[styles.kpiVal, { color: COLORS.amber }]}>
              {summary?.counts.pendingOrders ?? 0}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>REJECTED</Text>
            <Text style={[styles.kpiVal, { color: COLORS.red }]}>
              {summary?.counts.rejectedOrders ?? 0}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>REGULAR / SUB</Text>
            <Text style={styles.kpiVal}>
              {summary?.counts.regularOrders ?? 0} / {summary?.counts.subscriptionOrders ?? 0}
            </Text>
          </View>
        </View>

        {/* Noida Sector-Wise Breakdown */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Noida Sector-Wise Orders</Text>
          {(summary?.sectorBreakdown || []).length === 0 ? (
            <Text style={styles.emptySmall}>No orders in this date range.</Text>
          ) : (
            (summary?.sectorBreakdown || []).map((sec) => {
              const pct = Math.round((sec.count / maxSectorCount) * 100);
              return (
                <View key={sec.sector} style={styles.barRow}>
                  <View style={styles.barHeader}>
                    <Text style={styles.barTitle}>
                      {sec.sector}
                      {sec.avgDistanceKm !== null ? ` (~${sec.avgDistanceKm} km)` : ''}
                    </Text>
                    <Text style={styles.barCount}>{sec.count} orders</Text>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.max(5, pct)}%` }]} />
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Kitchen 8-Way Direction Analytics */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Kitchen Direction Analytics</Text>
          {summary && (
            <Text style={styles.kitchenSub}>
              Relative to {summary.kitchen.label} ({summary.kitchen.lat}, {summary.kitchen.lng})
            </Text>
          )}
          {(summary?.directionBreakdown || []).map((d) => {
            const pct = Math.round((d.count / maxDirCount) * 100);
            const isUnverified = d.direction === 'Unverified';
            return (
              <View key={d.direction} style={styles.barRow}>
                <View style={styles.barHeader}>
                  <Text style={styles.barTitle}>{d.direction}</Text>
                  <Text style={styles.barCount}>{d.count} orders</Text>
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      isUnverified && { backgroundColor: COLORS.textMuted },
                      { width: d.count === 0 ? '0%' : `${Math.max(5, pct)}%` },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>

        {/* Locality Breakdown */}
        {(summary?.localityBreakdown || []).length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Top Localities & Societies</Text>
            {(summary?.localityBreakdown || []).map((loc, idx) => (
              <View key={`${loc.locality}-${idx}`} style={styles.locRow}>
                <Text style={styles.locName}>
                  {loc.locality} ({loc.sector})
                </Text>
                <Text style={styles.locCount}>{loc.count} orders</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={customOpen} transparent animationType="fade" onRequestClose={() => setCustomOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>Custom Date Range (IST)</Text>
            <Text style={styles.inputLabel}>From (YYYY-MM-DD)</Text>
            <TextInput value={customStart} onChangeText={setCustomStart} style={styles.dateInput} />
            <Text style={styles.inputLabel}>To (YYYY-MM-DD)</Text>
            <TextInput value={customEnd} onChangeText={setCustomEnd} style={styles.dateInput} />
            <TouchableOpacity
              onPress={() => {
                setCustomOpen(false);
                fetchSummary();
              }}
              style={styles.applyBtn}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.applyBtnText}>Apply Date Filter</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    backgroundColor: COLORS.surface,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  title: { fontSize: 22, fontWeight: '900', color: COLORS.textPrimary },
  editRangeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  editRangeText: { fontSize: 12.5, fontWeight: '800', color: COLORS.accentDark },
  pillsRow: { paddingHorizontal: 16, gap: 8 },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  pillText: { fontSize: 13, fontWeight: '800', color: COLORS.textSecondary },
  pillTextActive: { color: COLORS.white },
  content: { padding: 16, paddingBottom: 32 },
  errBox: {
    backgroundColor: COLORS.redSoft,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    marginBottom: 12,
  },
  errText: { fontSize: 13, fontWeight: '700', color: COLORS.red },
  rangeHint: { fontSize: 12.5, fontWeight: '700', color: COLORS.textMuted, marginBottom: 10 },
  exportRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  exportBtn: {
    flex: 1,
    minHeight: 46,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  exportText: { fontSize: 14, fontWeight: '800', color: COLORS.accentDark },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  kpiCard: {
    width: '48.3%',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiLabel: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted },
  kpiVal: { fontSize: 24, fontWeight: '900', color: COLORS.textPrimary, marginTop: 4 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 16.5, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 8 },
  kitchenSub: { fontSize: 12, color: COLORS.textMuted, marginBottom: 10 },
  emptySmall: { fontSize: 13.5, color: COLORS.textMuted },
  barRow: { marginBottom: 11 },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, gap: 8 },
  barTitle: { fontSize: 13.5, fontWeight: '700', color: COLORS.textPrimary, flex: 1 },
  barCount: { fontSize: 13, fontWeight: '800', color: COLORS.textSecondary },
  track: { height: 10, borderRadius: 5, backgroundColor: COLORS.surfaceAlt, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: COLORS.accent, borderRadius: 5 },
  locRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1EAE0',
  },
  locName: { fontSize: 13.5, fontWeight: '600', color: COLORS.textPrimary, flex: 1 },
  locCount: { fontSize: 13, fontWeight: '800', color: COLORS.accentDark },
  backdrop: { flex: 1, backgroundColor: 'rgba(29,17,12,0.58)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: COLORS.surface, borderRadius: RADII.lg, padding: 18 },
  dialogTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 10 },
  inputLabel: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary, marginBottom: 4 },
  dateInput: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  applyBtn: {
    backgroundColor: COLORS.accent,
    minHeight: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
});
