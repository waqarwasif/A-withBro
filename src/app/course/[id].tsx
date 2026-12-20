import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import { ExportFilter } from '../../domain/pdfExport';
import { Course, Photo } from '../../domain/types';
import { fetchCourses } from '../../features/courses/coursesService';
import {
  ExportCancelledError,
  exportPhotosToPdfAndShare,
  PdfExportProgress,
} from '../../features/export/pdfExportService';
import {
  fetchCoursePhotos,
  moveLibraryPhotos,
  softDeleteLibraryPhotos,
} from '../../features/library/libraryService';
import { getPhotoFileUri } from '../../platform/files';
import { AppButton, TextField } from '../../ui/components';
import { useResponsiveLayout } from '../../ui/responsive';
import { useTheme } from '../../ui/theme';
import { RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from '../../ui/tokens';

type ListRow =
  | { type: 'header'; key: string; title: string; count: number }
  | { type: 'photo-row'; key: string; photos: Photo[] };

export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isUnsorted = id === 'unsorted';
  const courseId = isUnsorted ? null : (id ?? null);

  const db = useSQLiteContext();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { horizontalPadding, contentMaxWidth, gridColumns } = useResponsiveLayout();

  const [course, setCourse] = useState<Course | null>(null);
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [moveModalOpen, setMoveModalOpen] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exportProgress, setExportProgress] = useState<PdfExportProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const selectionMode = selectedIds.size > 0;

  const loadData = useCallback(async () => {
    const [courseList, photoList] = await Promise.all([
      fetchCourses(db, true),
      fetchCoursePhotos(db, courseId, sortOrder),
    ]);
    setAllCourses(courseList.filter((c) => !c.archived));
    setCourse(courseId ? courseList.find((c) => c.id === courseId) ?? null : null);
    setPhotos(photoList);
  }, [db, courseId, sortOrder]);

  useFocusEffect(
    useCallback(() => {
      loadData().catch(console.error);
    }, [loadData]),
  );

  const listRows = useMemo<ListRow[]>(() => {
    const groups = new Map<string, Photo[]>();
    for (const p of photos) {
      const dateKey = p.lectureDate ?? 'Unknown date';
      const existing = groups.get(dateKey);
      if (existing) {
        existing.push(p);
      } else {
        groups.set(dateKey, [p]);
      }
    }

    const rows: ListRow[] = [];
    for (const [dateKey, groupPhotos] of groups.entries()) {
      rows.push({
        type: 'header',
        key: `h-${dateKey}`,
        title: dateKey,
        count: groupPhotos.length,
      });
      for (let i = 0; i < groupPhotos.length; i += gridColumns) {
        const chunk = groupPhotos.slice(i, i + gridColumns);
        rows.push({
          type: 'photo-row',
          key: `r-${dateKey}-${chunk[0].id}`,
          photos: chunk,
        });
      }
    }
    return rows;
  }, [photos, gridColumns]);

  const toggleSelect = (photoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  };

  const handleBulkMove = async (targetCourseId: string | null) => {
    const ids = Array.from(selectedIds);
    await moveLibraryPhotos(db, ids, targetCourseId);
    setSelectedIds(new Set());
    setMoveModalOpen(false);
    await loadData();
  };

  const handleBulkDelete = () => {
    const count = selectedIds.size;
    Alert.alert(
      `Move ${count} photo${count === 1 ? '' : 's'} to Recently deleted?`,
      'They will stay in Recently deleted for 30 days.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await softDeleteLibraryPhotos(db, Array.from(selectedIds));
            setSelectedIds(new Set());
            await loadData();
          },
        },
      ],
    );
  };

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const p of photos) {
      if (p.lectureDate) set.add(p.lectureDate);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [photos]);

  const title = isUnsorted ? 'Unsorted' : course?.name ?? 'Course';

  const runPdfExport = async (filter: ExportFilter) => {
    setExportModalOpen(false);
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportProgress({ current: 0, total: photos.length, partIndex: 1, totalParts: 1 });

    try {
      await exportPhotosToPdfAndShare(photos, title, filter, {
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      setSelectedIds(new Set());
    } catch (err) {
      if (!(err instanceof ExportCancelledError)) {
        Alert.alert('Export failed', err instanceof Error ? err.message : 'Could not export PDF.');
      }
    } finally {
      exportAbortRef.current = null;
      setExportProgress(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {photos.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Export PDF"
                  onPress={() => {
                    if (availableDates.length > 0) {
                      setFromDate(availableDates[availableDates.length - 1]);
                      setToDate(availableDates[0]);
                    }
                    setExportModalOpen(true);
                  }}
                  style={{ minHeight: TOUCH_TARGET_MIN, justifyContent: 'center', paddingHorizontal: 8 }}
                >
                  <Text style={[TYPE_SCALE.captionBold, { color: colors.primary }]}>PDF</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Toggle sort order"
                onPress={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                style={{ minHeight: TOUCH_TARGET_MIN, justifyContent: 'center', paddingHorizontal: 8 }}
              >
                <Text style={[TYPE_SCALE.captionBold, { color: colors.primary }]}>
                  {sortOrder === 'desc' ? 'Newest' : 'Oldest'}
                </Text>
              </Pressable>
            </View>
          ),
        }}
      />

      {photos.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons
            name={isUnsorted ? 'file-tray-outline' : 'camera-outline'}
            size={44}
            color={colors.muted}
          />
          <Text style={[TYPE_SCALE.body, { color: colors.muted, textAlign: 'center', marginTop: SPACING.md }]}>
            {isUnsorted
              ? "These didn't match a class time. Move them to a course."
              : 'No lectures yet. Take a photo of the board to start.'}
          </Text>
          {!isUnsorted ? (
            <AppButton
              label="Open Camera"
              style={{ marginTop: SPACING.lg }}
              onPress={() => router.push('/camera')}
            />
          ) : null}
        </View>
      ) : (
        <FlashList
          data={listRows}
          keyExtractor={(item) => item.key}
          contentContainerStyle={{
            paddingHorizontal: horizontalPadding,
            paddingBottom: selectionMode ? 116 + insets.bottom : SPACING.xxl,
            width: '100%',
            maxWidth: contentMaxWidth,
            alignSelf: 'center',
          }}
          renderItem={({ item }) => {
            if (item.type === 'header') {
              return (
                <View style={styles.dateHeader}>
                  <Text style={[TYPE_SCALE.heading, { color: colors.text }]}>{item.title}</Text>
                  <Text style={[TYPE_SCALE.caption, { color: colors.muted }]}>
                    {item.count} photo{item.count === 1 ? '' : 's'}
                  </Text>
                </View>
              );
            }

            return (
              <View style={styles.photoPairRow}>
                {item.photos.map((photo) => {
                  const selected = selectedIds.has(photo.id);
                  return (
                    <Pressable
                      key={photo.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Lecture photo from ${photo.lectureDate ?? 'unknown date'}`}
                      onPress={() => {
                        if (selectionMode) {
                          toggleSelect(photo.id);
                        } else {
                          router.push({
                            pathname: '/viewer/[id]',
                            params: {
                              id: photo.id,
                              courseId: isUnsorted ? 'unsorted' : (courseId ?? ''),
                              sort: sortOrder,
                            },
                          });
                        }
                      }}
                      onLongPress={() => toggleSelect(photo.id)}
                      style={[
                        styles.thumbCard,
                        {
                          borderColor: selected ? colors.primary : colors.border,
                          borderWidth: selected ? 3 : 1,
                        },
                      ]}
                    >
                      <Image
                        source={{ uri: getPhotoFileUri(photo.fileName) }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={120}
                      />
                      {selected ? (
                        <View style={[styles.checkBadge, { backgroundColor: colors.primary }]}>
                          <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
                {Array.from({ length: Math.max(0, gridColumns - item.photos.length) }).map((_, emptyIdx) => (
                  <View key={`empty-${emptyIdx}`} style={{ flex: 1 }} />
                ))}
              </View>
            );
          }}
        />
      )}

      {selectionMode ? (
        <View
          style={[
            styles.selectionBar,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(SPACING.md, insets.bottom),
              flexWrap: 'wrap',
              gap: SPACING.sm,
            },
          ]}
        >
          <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>
            {selectedIds.size} selected
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
            <AppButton
              label="PDF"
              variant="secondary"
              onPress={() => runPdfExport({ type: 'selected', ids: Array.from(selectedIds) })}
            />
            <AppButton label="Move" variant="secondary" onPress={() => setMoveModalOpen(true)} />
            <AppButton label="Delete" variant="danger" onPress={handleBulkDelete} />
            <AppButton label="Cancel" variant="secondary" onPress={() => setSelectedIds(new Set())} />
          </View>
        </View>
      ) : null}

      <Modal
        visible={moveModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setMoveModalOpen(false)}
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
              Move {selectedIds.size} photo{selectedIds.size === 1 ? '' : 's'} to
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              <Pressable
                onPress={() => handleBulkMove(null)}
                style={[styles.courseOption, { borderColor: colors.border }]}
              >
                <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>Unsorted</Text>
              </Pressable>
              {allCourses.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => handleBulkMove(c.id)}
                  style={[styles.courseOption, { borderColor: colors.border }]}
                >
                  <View style={[styles.courseDot, { backgroundColor: c.color }]} />
                  <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>{c.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <AppButton
              label="Cancel"
              variant="secondary"
              style={{ marginTop: SPACING.md }}
              onPress={() => setMoveModalOpen(false)}
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={exportModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setExportModalOpen(false)}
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
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[TYPE_SCALE.heading, { color: colors.text, marginBottom: SPACING.md }]}>
                Export PDF (oldest first)
              </Text>
            <AppButton
              label={`Export all (${photos.length} photos)`}
              onPress={() => runPdfExport({ type: 'all' })}
            />

            {availableDates.length > 0 ? (
              <>
                <Text
                  style={[
                    TYPE_SCALE.captionBold,
                    { color: colors.muted, marginTop: SPACING.lg, marginBottom: SPACING.xs },
                  ]}
                >
                  ONE LECTURE DATE
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                    {availableDates.map((d) => (
                      <AppButton
                        key={d}
                        label={d}
                        variant="secondary"
                        onPress={() => runPdfExport({ type: 'single_date', date: d })}
                      />
                    ))}
                  </View>
                </ScrollView>

                <Text
                  style={[
                    TYPE_SCALE.captionBold,
                    { color: colors.muted, marginTop: SPACING.lg, marginBottom: SPACING.xs },
                  ]}
                >
                  DATE RANGE (YYYY-MM-DD)
                </Text>
                <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                  <View style={{ flex: 1 }}>
                    <TextField label="From" value={fromDate} onChangeText={setFromDate} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextField label="To" value={toDate} onChangeText={setToDate} />
                  </View>
                </View>
                <AppButton
                  label="Export date range"
                  variant="secondary"
                  onPress={() => runPdfExport({ type: 'date_range', fromDate, toDate })}
                />
              </>
            ) : null}

            <AppButton
              label="Cancel"
              variant="secondary"
              style={{ marginTop: SPACING.md }}
              onPress={() => setExportModalOpen(false)}
            />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={exportProgress !== null} transparent animationType="fade">
        <View style={styles.progressBackdrop}>
          <View
            style={[
              styles.progressCard,
              { backgroundColor: colors.surface, maxWidth: 420 },
            ]}
          >
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={[TYPE_SCALE.heading, { color: colors.text, marginTop: SPACING.md }]}>
              Building PDF…
            </Text>
            {exportProgress ? (
              <Text style={[TYPE_SCALE.body, { color: colors.muted, marginTop: SPACING.xs }]}>
                Photo {exportProgress.current} of {exportProgress.total}
                {exportProgress.totalParts > 1
                  ? ` (Part ${exportProgress.partIndex}/${exportProgress.totalParts})`
                  : ''}
              </Text>
            ) : null}
            <AppButton
              label="Cancel export"
              variant="danger"
              style={{ marginTop: SPACING.lg, width: '100%' }}
              onPress={() => exportAbortRef.current?.abort()}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.screenMargin,
  },
  dateHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  photoPairRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  thumbCard: {
    flex: 1,
    aspectRatio: 4 / 3,
    borderRadius: RADIUS.thumbnail,
    overflow: 'hidden',
  },
  checkBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.screenMargin,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  courseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: SPACING.sm,
  },
  progressBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.screenMargin,
  },
  progressCard: {
    width: '100%',
    borderRadius: RADIUS.sheet,
    padding: SPACING.xl,
    alignItems: 'center',
  },
});
