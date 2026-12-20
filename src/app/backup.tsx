import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createExpoSqlExecutor } from '../data/db';
import {
  registerBackupTaskAsync,
  unregisterBackupTaskAsync,
} from '../features/backup/backgroundTask';
import {
  BackupStatus,
  getBackupStatus,
  restoreFromDrive,
  RestoreProgress,
  runBackupSync,
  setBackupEnabled,
  setBackupWifiOnly,
} from '../features/backup/backupService';
import { defaultBackupGateway } from '../features/backup/defaultGateway';
import {
  getSignedInGoogleEmail,
  signInWithGoogle,
  signOutGoogle,
} from '../platform/auth';
import { AppButton } from '../ui/components';
import { useResponsiveLayout } from '../ui/responsive';
import { useTheme } from '../ui/theme';
import { RADIUS, SPACING, TYPE_SCALE } from '../ui/tokens';

export default function BackupScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();

  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<RestoreProgress | null>(null);

  const loadStatus = useCallback(async () => {
    const s = await getBackupStatus(createExpoSqlExecutor(db));
    setStatus(s);
    setSignedInEmail(getSignedInGoogleEmail());
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadStatus().catch(console.error);
    }, [loadStatus]),
  );

  const handleSignIn = async () => {
    setBusyMessage('Signing in…');
    try {
      const user = await signInWithGoogle();
      setSignedInEmail(user.email);
      await setBackupEnabled(createExpoSqlExecutor(db), true);
      await registerBackupTaskAsync();
      await loadStatus();
    } catch (err) {
      Alert.alert('Sign-in failed', err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSignOut = async () => {
    Alert.alert(
      'Sign out of Google?',
      'Your local photos and courses will stay on this phone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          onPress: async () => {
            await signOutGoogle();
            await setBackupEnabled(createExpoSqlExecutor(db), false);
            await unregisterBackupTaskAsync();
            setSignedInEmail(null);
            await loadStatus();
          },
        },
      ],
    );
  };

  const handleToggleEnabled = async (value: boolean) => {
    const executor = createExpoSqlExecutor(db);
    if (value && !signedInEmail) {
      await handleSignIn();
      return;
    }
    await setBackupEnabled(executor, value);
    if (value) {
      await registerBackupTaskAsync();
    } else {
      await unregisterBackupTaskAsync();
    }
    await loadStatus();
  };

  const handleToggleWifiOnly = async (value: boolean) => {
    await setBackupWifiOnly(createExpoSqlExecutor(db), value);
    await loadStatus();
  };

  const handleRestore = async () => {
    setBusyMessage('Restoring from Google Drive…');
    setRestoreProgress(null);
    try {
      const res = await restoreFromDrive(createExpoSqlExecutor(db), defaultBackupGateway, {
        onProgress: setRestoreProgress,
      });
      await registerBackupTaskAsync();
      await loadStatus();
      Alert.alert(
        'Restore complete',
        `Restored ${res.coursesCount} course(s) and downloaded ${res.downloadedPhotos} photo(s).`,
        [{ text: 'OK', onPress: () => router.replace('/(tabs)') }],
      );
    } catch (err) {
      Alert.alert('Restore failed', err instanceof Error ? err.message : 'Could not restore.');
    } finally {
      setBusyMessage(null);
      setRestoreProgress(null);
    }
  };

  const handleBackupNow = async () => {
    setBusyMessage('Backing up to Google Drive…');
    try {
      const outcome = await runBackupSync(createExpoSqlExecutor(db), defaultBackupGateway);
      await loadStatus();
      if (outcome.status === 'needs_restore') {
        Alert.alert(
          'Backup from another phone found',
          'Restore the existing Google Drive backup before uploading from this phone?',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Restore now', onPress: handleRestore },
          ],
        );
      } else if (outcome.status === 'blocked') {
        Alert.alert('Backup paused', outcome.reason);
      } else if (outcome.status === 'synced') {
        Alert.alert(
          'Backup complete',
          `Uploaded ${outcome.uploadedCount} photo(s).`,
        );
      }
    } finally {
      setBusyMessage(null);
    }
  };

  if (!status) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: horizontalPadding,
          paddingTop: SPACING.lg,
          paddingBottom: SPACING.xxl,
          width: '100%',
          maxWidth: contentMaxWidth,
          alignSelf: 'center',
        }}
      >
      <Text style={[TYPE_SCALE.body, { color: colors.muted, marginBottom: SPACING.lg }]}>
        Optional backup to your own Google Drive (A+withbro/ folder only). Signing out keeps all
        local photos on your phone.
      </Text>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[TYPE_SCALE.captionBold, { color: colors.muted }]}>GOOGLE ACCOUNT</Text>
        <Text style={[TYPE_SCALE.bodyBold, { color: colors.text, marginTop: SPACING.xs }]}>
          {signedInEmail ?? 'Not signed in'}
        </Text>
        <View style={{ marginTop: SPACING.md }}>
          {signedInEmail ? (
            <AppButton label="Sign out" variant="secondary" onPress={handleSignOut} />
          ) : (
            <AppButton label="Sign in with Google" onPress={handleSignIn} disabled={Boolean(busyMessage)} />
          )}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: SPACING.md }}>
            <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>Enable Drive backup</Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.muted }]}>
              Backs up when the app opens and in the background.
            </Text>
          </View>
          <Switch
            value={status.enabled}
            onValueChange={handleToggleEnabled}
            trackColor={{ true: colors.primary }}
          />
        </View>

        <View style={[styles.switchRow, { marginTop: SPACING.md }]}>
          <View style={{ flex: 1, paddingRight: SPACING.md }}>
            <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>Wi-Fi only</Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.muted }]}>
              Turn off to allow uploads over mobile data.
            </Text>
          </View>
          <Switch
            value={status.wifiOnly}
            onValueChange={handleToggleWifiOnly}
            trackColor={{ true: colors.primary }}
          />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[TYPE_SCALE.captionBold, { color: colors.muted }]}>STATUS</Text>
        <Text style={[TYPE_SCALE.body, { color: colors.text, marginTop: SPACING.xs }]}>
          Last backup:{' '}
          {status.lastBackupAt ? new Date(status.lastBackupAt).toLocaleString() : 'Never'}
        </Text>
        <Text style={[TYPE_SCALE.body, { color: colors.text, marginTop: SPACING.xs }]}>
          Photos waiting: {status.pendingCount}
        </Text>
        {status.lastError ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: colors.chipBg, borderColor: colors.danger },
            ]}
          >
            <Text style={[TYPE_SCALE.captionBold, { color: colors.danger }]}>
              {status.lastError}
            </Text>
          </View>
        ) : null}
      </View>

      {busyMessage ? (
        <View style={{ alignItems: 'center', marginVertical: SPACING.md }}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[TYPE_SCALE.captionBold, { color: colors.text, marginTop: SPACING.xs }]}>
            {busyMessage}
            {restoreProgress ? ` (${restoreProgress.current}/${restoreProgress.total})` : ''}
          </Text>
        </View>
      ) : null}

      <View style={{ gap: SPACING.sm, marginTop: SPACING.sm }}>
        <AppButton
          label="Back up now"
          disabled={!status.enabled || Boolean(busyMessage)}
          onPress={handleBackupNow}
        />
        <AppButton
          label="Restore from Google Drive"
          variant="secondary"
          disabled={!signedInEmail || Boolean(busyMessage)}
          onPress={handleRestore}
        />
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorBanner: {
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.thumbnail,
    borderWidth: 1,
  },
});
