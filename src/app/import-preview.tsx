import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Course } from '../domain/types';
import { fetchCourses } from '../features/courses/coursesService';
import {
  commitImportPreview,
  ImportPreviewItem,
  pickAndPrepareImport,
} from '../features/import/importService';
import { fetchActiveSlots } from '../features/timetable/timetableService';
import { AppButton } from '../ui/components';
import { useResponsiveLayout } from '../ui/responsive';
import { useTheme } from '../ui/theme';
import { RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from '../ui/tokens';

export default function ImportPreviewScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();

  const [courses, setCourses] = useState<Course[]>([]);
  const [items, setItems] = useState<ImportPreviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingTempKey, setEditingTempKey] = useState<string | null>(null);

  useEffect(() => {
    fetchCourses(db, false).then(setCourses).catch(console.error);
  }, [db]);

  const handlePickPhotos = async () => {
    setLoading(true);
    try {
      const slots = await fetchActiveSlots(db);
      const res = await pickAndPrepareImport(db, slots);
      if (!res.canceled) {
        setItems(res.items);
      }
    } catch (err) {
      Alert.alert('Import error', err instanceof Error ? err.message : 'Could not read photos.');
    } finally {
      setLoading(false);
    }
  };

  const courseLabel = (courseId: string | null) => {
    if (!courseId) return 'Unsorted';
    return courses.find((c) => c.id === courseId)?.name ?? 'Unsorted';
  };

  const courseColor = (courseId: string | null) => {
    if (!courseId) return colors.muted;
    return courses.find((c) => c.id === courseId)?.color ?? colors.muted;
  };

  const updateItemCourse = (tempKey: string, courseId: string | null) => {
    setItems((prev) =>
      prev.map((it) =>
        it.tempKey === tempKey ? { ...it, destinationCourseId: courseId } : it,
      ),
    );
    setEditingTempKey(null);
  };

  const toggleRestoreDeleted = (tempKey: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.tempKey === tempKey
          ? { ...it, restoreDeletedMatch: !it.restoreDeletedMatch }
          : it,
      ),
    );
  };

  const actionableCount = items.filter(
    (it) => it.status === 'new' || (it.status === 'duplicate_deleted' && it.restoreDeletedMatch),
  ).length;

  const handleConfirmImport = async () => {
    if (saving || items.length === 0) return;
    setSaving(true);
    try {
      const res = await commitImportPreview(db, items);
      Alert.alert(
        'Import complete',
        `Imported: ${res.importedCount}\nRestored from Recently deleted: ${res.restoredCount}\nSkipped duplicates: ${res.skippedCount}`,
        [{ text: 'OK', onPress: () => router.back() }],
      );
    } catch (err) {
      Alert.alert('Import failed', err instanceof Error ? err.message : 'Could not save photos.');
    } finally {
      setSaving(false);
    }
  };

  const newCount = items.filter((i) => i.status === 'new').length;
  const deletedMatchCount = items.filter((i) => i.status === 'duplicate_deleted').length;
  const activeDupCount = items.filter((i) => i.status === 'duplicate_active').length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: horizontalPadding,
          paddingTop: SPACING.lg,
          paddingBottom: 120 + insets.bottom,
          width: '100%',
          maxWidth: contentMaxWidth,
          alignSelf: 'center',
        }}
      >
        <Text style={[TYPE_SCALE.body, { color: colors.muted, marginBottom: SPACING.md }]}>
          Pick lecture board photos from your gallery. Originals stay untouched, and photos without
          a reliable capture time go to Unsorted.
        </Text>

        <AppButton
          label={items.length > 0 ? 'Pick different photos' : 'Pick photos from gallery'}
          onPress={handlePickPhotos}
          disabled={loading || saving}
        />

        {loading ? (
          <View style={{ paddingVertical: SPACING.xl, alignItems: 'center' }}>
            <ActivityIndicator color={colors.primary} />
            <Text style={[TYPE_SCALE.caption, { color: colors.muted, marginTop: SPACING.sm }]}>
              Reading capture times & checking duplicates…
            </Text>
          </View>
        ) : null}

        {items.length > 0 ? (
          <>
            <Text style={[TYPE_SCALE.captionBold, { color: colors.text, marginTop: SPACING.lg }]}>
              {newCount} new · {deletedMatchCount} in Recently deleted · {activeDupCount} duplicate
              skipped
            </Text>

            <View style={{ marginTop: SPACING.md, gap: SPACING.sm }}>
              {items.map((item) => {
                const isActiveDup = item.status === 'duplicate_active';
                const isDeletedMatch = item.status === 'duplicate_deleted';

                return (
                  <View
                    key={item.tempKey}
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        opacity: isActiveDup ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Image source={{ uri: item.uri }} style={styles.thumb} contentFit="cover" />
                    <View style={{ flex: 1, marginLeft: SPACING.md }}>
                      <Text style={[TYPE_SCALE.captionBold, { color: colors.text }]} numberOfLines={1}>
                        {item.capturedAt
                          ? item.capturedAt.toLocaleString()
                          : 'No capture time → Unsorted'}
                      </Text>

                      {isActiveDup ? (
                        <Text style={[TYPE_SCALE.caption, { color: colors.muted, marginTop: 4 }]}>
                          Already in library (skipped)
                        </Text>
                      ) : isDeletedMatch ? (
                        <View style={{ marginTop: SPACING.xs, gap: SPACING.xs }}>
                          <Text style={[TYPE_SCALE.caption, { color: colors.accent }]}>
                            Matches a photo in Recently deleted
                          </Text>
                          <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                            <Pressable
                              onPress={() => toggleRestoreDeleted(item.tempKey)}
                              style={[
                                styles.smallPill,
                                {
                                  backgroundColor: item.restoreDeletedMatch
                                    ? colors.primary
                                    : colors.chipBg,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  TYPE_SCALE.captionBold,
                                  { color: item.restoreDeletedMatch ? '#FFFFFF' : colors.text },
                                ]}
                              >
                                {item.restoreDeletedMatch ? 'Will restore' : 'Skip'}
                              </Text>
                            </Pressable>
                            {item.restoreDeletedMatch ? (
                              <Pressable
                                onPress={() => setEditingTempKey(item.tempKey)}
                                style={[styles.smallPill, { backgroundColor: colors.chipBg }]}
                              >
                                <Text style={[TYPE_SCALE.captionBold, { color: colors.text }]}>
                                  → {courseLabel(item.destinationCourseId)}
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setEditingTempKey(item.tempKey)}
                          style={[styles.destBtn, { backgroundColor: colors.chipBg }]}
                        >
                          <View
                            style={[
                              styles.dot,
                              { backgroundColor: courseColor(item.destinationCourseId) },
                            ]}
                          />
                          <Text style={[TYPE_SCALE.captionBold, { color: colors.text, flex: 1 }]}>
                            {courseLabel(item.destinationCourseId)}
                          </Text>
                          <Ionicons name="chevron-down" size={14} color={colors.muted} />
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>

      {items.length > 0 ? (
        <View
          style={[
            styles.footerBar,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(SPACING.md, insets.bottom),
            },
          ]}
        >
          <View style={{ width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' }}>
            <AppButton
              label={
                saving
                  ? 'Importing…'
                  : actionableCount > 0
                    ? `Confirm (${actionableCount})`
                    : 'Done (nothing to import)'
              }
              disabled={saving}
              onPress={actionableCount > 0 ? handleConfirmImport : () => router.back()}
            />
          </View>
        </View>
      ) : null}

      <Modal
        visible={editingTempKey !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingTempKey(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: colors.surface,
                paddingHorizontal: horizontalPadding,
                maxWidth: contentMaxWidth,
                width: '100%',
                alignSelf: 'center',
                maxHeight: '88%',
              },
            ]}
          >
            <Text style={[TYPE_SCALE.heading, { color: colors.text, marginBottom: SPACING.md }]}>
              Choose destination
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              <Pressable
                onPress={() => editingTempKey && updateItemCourse(editingTempKey, null)}
                style={[styles.courseOption, { borderColor: colors.border }]}
              >
                <View style={[styles.dot, { backgroundColor: colors.muted }]} />
                <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>Unsorted</Text>
              </Pressable>
              {courses.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => editingTempKey && updateItemCourse(editingTempKey, c.id)}
                  style={[styles.courseOption, { borderColor: colors.border }]}
                >
                  <View style={[styles.dot, { backgroundColor: c.color }]} />
                  <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>{c.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <AppButton
              label="Cancel"
              variant="secondary"
              style={{ marginTop: SPACING.md }}
              onPress={() => setEditingTempKey(null)}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.sm,
  },
  thumb: {
    width: 68,
    height: 68,
    borderRadius: RADIUS.thumbnail,
  },
  destBtn: {
    minHeight: TOUCH_TARGET_MIN,
    marginTop: SPACING.xs,
    borderRadius: RADIUS.thumbnail,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  smallPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    justifyContent: 'center',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: SPACING.xs,
  },
  footerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.screenMargin,
    paddingVertical: SPACING.md,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: RADIUS.sheet,
    borderTopRightRadius: RADIUS.sheet,
    padding: SPACING.screenMargin,
    paddingBottom: SPACING.xxl,
  },
  courseOption: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
