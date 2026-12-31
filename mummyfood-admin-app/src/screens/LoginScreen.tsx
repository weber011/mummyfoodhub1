import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADII } from '../theme/theme';

export function LoginScreen() {
  const { signIn, loginLoading, loginError, serverUrl, updateServerUrl } = useAppState();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showServerBox, setShowServerBox] = useState(!serverUrl);
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [urlSavedMsg, setUrlSavedMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    if (showServerBox && urlInput.trim() && urlInput.trim() !== serverUrl) {
      await updateServerUrl(urlInput);
    }
    await signIn(username, password);
  };

  const handleSaveServerUrl = async () => {
    await updateServerUrl(urlInput);
    setUrlSavedMsg('Server URL saved.');
    setTimeout(() => setUrlSavedMsg(null), 2500);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandBox}>
            <Image
              // eslint-disable-next-line @typescript-eslint/no-require-imports
              source={require('../../assets/logo.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.brandTitle}>MummyFood Hub</Text>
            <Text style={styles.brandSubtitle}>Private Admin & Order Desk</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Administrator Sign In</Text>
            <Text style={styles.cardHint}>
              Sign in with your private server administrator credentials.
            </Text>

            {!!loginError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={COLORS.red} />
                <Text style={styles.errorText}>{loginError}</Text>
              </View>
            )}

            <Text style={styles.fieldLabel}>Username</Text>
            <View style={styles.inputRow}>
              <Ionicons name="person-outline" size={20} color={COLORS.textMuted} />
              <TextInput
                value={username}
                onChangeText={setUsername}
                placeholder="Enter admin username"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </View>

            <Text style={styles.fieldLabel}>Password</Text>
            <View style={styles.inputRow}>
              <Ionicons name="lock-closed-outline" size={20} color={COLORS.textMuted} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eyeBtn}
                hitSlop={10}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={21}
                  color={COLORS.textSecondary}
                />
                <Text style={styles.eyeLabel}>{showPassword ? 'Hide' : 'Show'}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loginLoading}
              activeOpacity={0.85}
              style={styles.signInBtn}
            >
              {loginLoading ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <>
                  <Text style={styles.signInText}>Sign In</Text>
                  <Ionicons name="arrow-forward" size={20} color={COLORS.white} />
                </>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => setShowServerBox((v) => !v)}
            style={styles.serverToggle}
          >
            <Ionicons name="server-outline" size={16} color={COLORS.textSecondary} />
            <Text style={styles.serverToggleText}>
              {showServerBox ? 'Hide Backend Server Setup' : 'Configure Backend Server URL'}
            </Text>
          </TouchableOpacity>

          {showServerBox && (
            <View style={styles.serverCard}>
              <Text style={styles.fieldLabel}>Admin Backend HTTPS URL</Text>
              <TextInput
                value={urlInput}
                onChangeText={setUrlInput}
                placeholder="https://api.mummyfoodhub.online"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={styles.urlInput}
              />
              <TouchableOpacity onPress={handleSaveServerUrl} style={styles.saveUrlBtn}>
                <Text style={styles.saveUrlText}>Save Server URL</Text>
              </TouchableOpacity>
              {!!urlSavedMsg && <Text style={styles.savedOk}>{urlSavedMsg}</Text>}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  brandBox: { alignItems: 'center', marginBottom: 22 },
  logo: { width: 80, height: 80, borderRadius: 20, marginBottom: 10 },
  brandTitle: { fontSize: 26, fontWeight: '900', color: COLORS.textPrimary },
  brandSubtitle: { fontSize: 15, fontWeight: '600', color: COLORS.textMuted, marginTop: 2 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textPrimary },
  cardHint: { fontSize: 13.5, color: COLORS.textMuted, marginTop: 3, marginBottom: 16 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: RADII.sm,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { flex: 1, color: COLORS.red, fontSize: 13.5, fontWeight: '700' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary, marginBottom: 6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    minHeight: 52,
    marginBottom: 14,
    gap: 8,
  },
  input: { flex: 1, fontSize: 16, color: COLORS.textPrimary, paddingVertical: 10 },
  eyeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  eyeLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  signInBtn: {
    backgroundColor: COLORS.accent,
    minHeight: 54,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  signInText: { color: COLORS.white, fontSize: 17, fontWeight: '800' },
  serverToggle: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  serverToggleText: { fontSize: 13.5, fontWeight: '700', color: COLORS.textSecondary },
  serverCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 6,
  },
  urlInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  saveUrlBtn: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    minHeight: 42,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveUrlText: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  savedOk: { marginTop: 8, fontSize: 13, fontWeight: '700', color: COLORS.green, textAlign: 'center' },
});
