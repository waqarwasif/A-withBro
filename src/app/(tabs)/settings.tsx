import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createExpoSqlExecutor } from '../../data/db';
import { formatBytes } from '../../domain/utils';
import { BackupStatus, getBackupStatus } from '../../features/backup/backupService';
import {
  isUnknownDateEditEnabled,
  setUnknownDateEditEnabled,
} from '../../features/library/libraryService';
import { getPhotosStorageStats, StorageStats } from '../../platform/files';
import { CourseSpineRow } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { RADIUS, SPACING, ThemeMode, TOUCH_TARGET_MIN, TYPE_SCALE } from '../../ui/tokens';

const THEME_OPTIONS: { label: string; value: ThemeMode }[] = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const { colors, mode, setMode } = useTheme();
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [allowUnknownDateEdit, setAllowUnknownDateEdit] = useState(false);

  useFocusEffect(
    useCallback(() => {
      Promise.all([
        getBackupStatus(createExpoSqlExecutor(db)),
        isUnknownDateEditEnabled(db),
      ])
        .then(([bStatus, unknownDateFlag]) => {
          setBackupStatus(bStatus);
          setAllowUnknownDateEdit(unknownDateFlag);
          setStorageStats(getPhotosStorageStats());
        })
        .catch(console.error);
    }, [db]),
  );

  const handleToggleUnknownDate = async (val: boolean) => {
    setAllowUnknownDateEdit(val);
    await setUnknownDateEditEnabled(db, val);
  };

  const backupSubtitle = !backupStatus?.enabled
    ? 'Off'
    : backupStatus.lastError
      ? backupStatus.lastError
      : `${backupStatus.pendingCount} waiting · ${
          backupStatus.lastBackupAt
            ? `Last: ${new Date(backupStatus.lastBackupAt).toLocaleDateString()}`
            : 'Not backed up yet'
        }`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: SPACING.screenMargin,
          paddingTop: SPACING.lg,
          paddingBottom: SPACING.xxl,
        }}
      >
        <Text style={[TYPE_SCALE.title, { color: colors.text, marginBottom: SPACING.xl }]}>
          Settings
        </Text>

        <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.sm }]}>
          APPEARANCE
        </Text>
        <View style={[styles.themeRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {THEME_OPTIONS.map((opt) => {
            const active = mode === opt.value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityLabel={`Theme ${opt.label}`}
                onPress={() => setMode(opt.value)}
                style={[
                  styles.themeOption,
                  {
                    backgroundColor: active ? colors.primary : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    TYPE_SCALE.captionBold,
                    { color: active ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text
          style={[
            TYPE_SCALE.captionBold,
            { color: colors.muted, marginTop: SPACING.xl, marginBottom: SPACING.sm },
          ]}
        >
          SCHEDULE & SETUP
        </Text>
        <CourseSpineRow
          color={colors.primary}
          title="Weekly Timetable"
          subtitle="Add, edit, or remove class times"
          onPress={() => router.push('/timetable')}
        />
        <CourseSpineRow
          color={colors.primary}
          title="Run Onboarding"
          subtitle="Quickly add courses and timetable"
          onPress={() => router.push('/onboarding')}
        />

        <Text
          style={[
            TYPE_SCALE.captionBold,
            { color: colors.muted, marginTop: SPACING.xl, marginBottom: SPACING.sm },
          ]}
        >
          BACKUP & LIBRARY
        </Text>
        <CourseSpineRow
          color={backupStatus?.enabled ? colors.success : colors.muted}
          title="Google Drive Backup"
          subtitle={backupSubtitle}
          onPress={() => router.push('/backup')}
        />
        <CourseSpineRow
          color={colors.danger}
          title="Recently deleted"
          subtitle="Photos kept for 30 days before permanent removal"
          onPress={() => router.push('/recently-deleted')}
        />

        <View
          style={[
            styles.infoCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>Storage used</Text>
          <Text style={[TYPE_SCALE.caption, { color: colors.muted, marginTop: 4 }]}>
            {storageStats
              ? `${storageStats.fileCount} photo file(s) · ${formatBytes(storageStats.totalBytes)}${
                  storageStats.freeBytes !== null
                    ? ` · ${formatBytes(storageStats.freeBytes)} free on phone`
                    : ''
                }`
              : 'Calculating…'}
          </Text>
        </View>

        <View
          style={[
            styles.infoCard,
            styles.switchRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={{ flex: 1, paddingRight: SPACING.md }}>
            <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>
              Set date for unknown-date photos
            </Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.muted }]}>
              Shows a Set date button in the viewer for photos without a lecture date.
            </Text>
          </View>
          <Switch
            accessibilityRole="switch"
            accessibilityLabel="Allow setting lecture date for unknown-date photos"
            value={allowUnknownDateEdit}
            onValueChange={handleToggleUnknownDate}
            trackColor={{ true: colors.primary }}
          />
        </View>

        <Text
          style={[
            TYPE_SCALE.captionBold,
            { color: colors.muted, marginTop: SPACING.xl, marginBottom: SPACING.sm },
          ]}
        >
          MILESTONE 1 DIAGNOSTICS
        </Text>
        <CourseSpineRow
          color={colors.accent}
          title="Import Capture-Time Test"
          subtitle="Verify EXIF DateTimeOriginal on this phone"
          onPress={() => router.push('/capture-time-test')}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  themeRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: 4,
    gap: 4,
  },
  themeOption: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADIUS.thumbnail - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCard: {
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_TARGET_MIN,
  },
});
