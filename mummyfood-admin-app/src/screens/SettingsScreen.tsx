import React from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADII } from '../theme/theme';
import { formatISTDateTime } from '../utils/formatters';

export function SettingsScreen() {
  const {
    admin,
    serverUrl,
    businessSettings,
    integrations,
    lastSuccessfulSyncAt,
    notificationPermissionStatus,
    fcmTokenError,
    refreshSettings,
    refreshDeviceRegistration,
    toggleDeliveryAvailability,
    updateNotificationPrefs,
    signOut,
  } = useAppState();

  const deliveryOpen = businessSettings?.deliveryOpen ?? true;
  const soundEnabled = businessSettings?.soundEnabled ?? true;
  const vibrationEnabled = businessSettings?.vibrationEnabled ?? true;
  const repeatSec = businessSettings?.repeatAlertIntervalSec ?? 8;

  const handleToggleDelivery = async (val: boolean) => {
    const res = await toggleDeliveryAvailability(val);
    if (!res.ok && Platform.OS !== 'web') {
      Alert.alert('Website Sync Error', res.error || 'Could not update delivery availability.');
    } else if (res.warning && Platform.OS !== 'web') {
      Alert.alert('Partial Sync Notice', res.warning);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Business Availability */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>BUSINESS AVAILABILITY</Text>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.rowTitle}>
                {deliveryOpen ? 'DELIVERY OPEN' : 'DELIVERY CLOSED'}
              </Text>
              <Text style={styles.rowSub}>
                {integrations?.websiteSupportsDeliveryToggle
                  ? 'Synchronized with website admin settings'
                  : 'Website checkout patch pending for full enforcement'}
              </Text>
            </View>
            <Switch
              value={deliveryOpen}
              onValueChange={handleToggleDelivery}
              trackColor={{ false: '#FCA5A5', true: '#86EFAC' }}
              thumbColor={deliveryOpen ? COLORS.green : COLORS.red}
            />
          </View>
        </View>

        {/* Repeating Order Alert Preferences */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>REPEATING NEW-ORDER ALERTS</Text>

          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Repeating Alert Sound</Text>
              <Text style={styles.rowSub}>
                Continues repeating until order is Accepted or Rejected
              </Text>
            </View>
            <Switch
              value={soundEnabled}
              onValueChange={(v) => {
                void updateNotificationPrefs({ soundEnabled: v });
              }}
              trackColor={{ false: '#D5C7B8', true: '#FDBA74' }}
              thumbColor={soundEnabled ? COLORS.accent : '#F4F4F5'}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Vibration Alert</Text>
              <Text style={styles.rowSub}>Pulse device with each repeating cycle</Text>
            </View>
            <Switch
              value={vibrationEnabled}
              onValueChange={(v) => {
                void updateNotificationPrefs({ vibrationEnabled: v });
              }}
              trackColor={{ false: '#D5C7B8', true: '#FDBA74' }}
              thumbColor={vibrationEnabled ? COLORS.accent : '#F4F4F5'}
            />
          </View>

          <View style={styles.divider} />

          <Text style={[styles.rowTitle, { marginBottom: 8 }]}>Repeat Interval</Text>
          <View style={styles.intervalRow}>
            {[5, 8, 12, 20].map((sec) => {
              const active = repeatSec === sec;
              return (
                <TouchableOpacity
                  key={sec}
                  onPress={() => updateNotificationPrefs({ repeatAlertIntervalSec: sec })}
                  style={[styles.intervalChip, active && styles.intervalChipActive]}
                >
                  <Text
                    style={[
                      styles.intervalText,
                      active && styles.intervalTextActive,
                    ]}
                  >
                    {sec}s
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.guidanceText}>
            Android Notice: Instant background sound requires Battery set to Unrestricted in Android App Info, Notification Permission Allowed, and Do Not Disturb off.
          </Text>
        </View>

        {/* System Integration & Sync Status */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionLabel}>LIVE SYSTEM CONNECTIONS</Text>
            <TouchableOpacity
              onPress={() => {
                refreshSettings();
                refreshDeviceRegistration();
              }}
            >
              <Text style={styles.checkLink}>Refresh</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.statusLine}>Backend: {serverUrl || 'Not configured'}</Text>
          <Text style={styles.statusLine}>
            Redis Sync Worker:{' '}
            {integrations?.redisConfigured
              ? integrations.redisReadOnlyMode
                ? 'Active (Read-Only Token)'
                : 'Active'
              : 'Not Configured on Backend'}
          </Text>
          <Text style={styles.statusLine}>
            Last Sync: {lastSuccessfulSyncAt ? formatISTDateTime(lastSuccessfulSyncAt) : 'Pending'}
          </Text>
          <Text style={styles.statusLine}>
            Notification Permission: {notificationPermissionStatus}
          </Text>
          <Text style={styles.statusLine}>
            FCM Push Status:{' '}
            {integrations?.fcm.configured && !fcmTokenError
              ? `Ready (${integrations.registeredAndroidDevices} device)`
              : fcmTokenError || integrations?.fcm.error || 'Pending Firebase setup'}
          </Text>
        </View>

        {/* Admin Security & Logout */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>ADMIN SECURITY</Text>
          <View style={styles.profileRow}>
            <View style={styles.avatar}>
              <Ionicons name="shield-checkmark" size={22} color={COLORS.accentDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{admin?.displayName || 'Administrator'}</Text>
              <Text style={styles.rowSub}>@{admin?.username || 'admin'}</Text>
            </View>
          </View>

          <TouchableOpacity onPress={() => signOut(false)} style={styles.logoutBtn}>
            <Ionicons name="log-out-outline" size={20} color={COLORS.red} />
            <Text style={styles.logoutText}>Sign Out</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => signOut(true)} style={styles.revokeAllBtn}>
            <Text style={styles.revokeAllText}>Sign Out & Revoke All Devices</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: { fontSize: 22, fontWeight: '900', color: COLORS.textPrimary },
  content: { padding: 16, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.4,
    marginBottom: 10,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.textPrimary },
  rowSub: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 2, lineHeight: 17 },
  divider: { height: 1, backgroundColor: '#F1EAE0', marginVertical: 12 },
  intervalRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  intervalChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intervalChipActive: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accent },
  intervalText: { fontSize: 13.5, fontWeight: '700', color: COLORS.textSecondary },
  intervalTextActive: { color: COLORS.accentDark, fontWeight: '800' },
  guidanceText: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
  checkLink: { fontSize: 12.5, fontWeight: '800', color: COLORS.accentDark },
  statusLine: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 5, fontWeight: '600' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutBtn: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: { fontSize: 15, fontWeight: '800', color: COLORS.red },
  revokeAllBtn: { marginTop: 10, alignItems: 'center', paddingVertical: 8 },
  revokeAllText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
});
