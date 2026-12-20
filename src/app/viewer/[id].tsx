import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Course, Photo } from '../../domain/types';
import { formatLocalDateYYYYMMDD, isValidYYYYMMDD } from '../../domain/utils';
import { fetchCourses } from '../../features/courses/coursesService';
import {
  fetchCoursePhotos,
  fetchPhotoById,
  isUnknownDateEditEnabled,
  moveLibraryPhotos,
  rotatePhotoInLibrary,
  setPhotoLectureDate,
  softDeleteLibraryPhotos,
} from '../../features/library/libraryService';
import { getPhotoFileUri } from '../../platform/files';
import { AppButton, TextField } from '../../ui/components';
import { useResponsiveLayout } from '../../ui/responsive';
import { useTheme } from '../../ui/theme';
import { RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from '../../ui/tokens';

function ZoomablePhotoPage({
  photo,
  cacheBuster,
  reduceMotion,
  pageWidth,
  pageHeight,
}: {
  photo: Photo;
  cacheBuster: number;
  reduceMotion: boolean;
  pageWidth: number;
  pageHeight: number;
}) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const timingDur = reduceMotion ? 0 : 200;

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(4, savedScale.value * e.scale));
    })
    .onEnd(() => {
      if (scale.value <= 1.02) {
        scale.value = withTiming(1, { duration: timingDur });
        savedScale.value = 1;
        translateX.value = withTiming(0, { duration: timingDur });
        translateY.value = withTiming(0, { duration: timingDur });
        savedX.value = 0;
        savedY.value = 0;
      } else {
        savedScale.value = scale.value;
      }
    });

  const pan = Gesture.Pan()
    .minPointers(1)
    .maxPointers(2)
    .onUpdate((e) => {
      if (scale.value > 1) {
        translateX.value = savedX.value + e.translationX;
        translateY.value = savedY.value + e.translationY;
      }
    })
    .onEnd(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1) {
        scale.value = withTiming(1, { duration: timingDur });
        savedScale.value = 1;
        translateX.value = withTiming(0, { duration: timingDur });
        translateY.value = withTiming(0, { duration: timingDur });
        savedX.value = 0;
        savedY.value = 0;
      } else {
        scale.value = withTiming(2.2, { duration: timingDur });
        savedScale.value = 2.2;
      }
    });

  const composed = Gesture.Simultaneous(pinch, pan, doubleTap);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const uri = `${getPhotoFileUri(photo.fileName)}?v=${cacheBuster}`;

  return (
    <View style={{ width: pageWidth, height: pageHeight, justifyContent: 'center' }}>
      <GestureDetector gesture={composed}>
        <Animated.View style={[{ flex: 1 }, animStyle]}>
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function ViewerScreen() {
  const { id, courseId, sort } = useLocalSearchParams<{
    id: string;
    courseId?: string;
    sort?: 'asc' | 'desc';
  }>();

  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();
  const pageHeight = Math.max(240, windowHeight - 160);

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [cacheBuster, setCacheBuster] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [allowUnknownDateEdit, setAllowUnknownDateEdit] = useState(false);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [dateText, setDateText] = useState(formatLocalDateYYYYMMDD(new Date()));
  const [dateError, setDateError] = useState<string | null>(null);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    isUnknownDateEditEnabled(db).then(setAllowUnknownDateEdit).catch(() => {});
  }, [db]);

  const loadPhotos = useCallback(async () => {
    try {
      const [activeCourses, single] = await Promise.all([
        fetchCourses(db, false),
        id ? fetchPhotoById(db, id) : Promise.resolve(null),
      ]);
      setCourses(activeCourses);

      if (courseId !== undefined) {
        const targetCourse = courseId === 'unsorted' || courseId === '' ? null : courseId;
        const list = await fetchCoursePhotos(db, targetCourse, sort === 'asc' ? 'asc' : 'desc');
        setPhotos(list);
        const idx = list.findIndex((p) => p.id === id);
        setCurrentIndex(idx >= 0 ? idx : 0);
      } else if (single) {
        setPhotos([single]);
        setCurrentIndex(0);
      } else {
        setPhotos([]);
      }
    } finally {
      setLoading(false);
    }
  }, [db, id, courseId, sort]);

  useEffect(() => {
    loadPhotos().catch(console.error);
  }, [loadPhotos]);

  const currentPhoto = photos[currentIndex] ?? null;

  const handleRotate = async () => {
    if (!currentPhoto || busy) return;
    setBusy(true);
    try {
      const updated = await rotatePhotoInLibrary(db, currentPhoto, 90);
      setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setCacheBuster((v) => v + 1);
    } catch (err) {
      Alert.alert('Rotate failed', err instanceof Error ? err.message : 'Could not rotate photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    if (!currentPhoto) return;
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert('Sharing unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(getPhotoFileUri(currentPhoto.fileName), {
        mimeType: 'image/jpeg',
      });
    } catch (err) {
      Alert.alert('Share failed', err instanceof Error ? err.message : 'Could not share photo.');
    }
  };

  const handleMove = async (targetCourseId: string | null) => {
    if (!currentPhoto) return;
    await moveLibraryPhotos(db, [currentPhoto.id], targetCourseId);
    setMoveModalOpen(false);
    const remaining = photos.filter((p) => p.id !== currentPhoto.id);
    if (remaining.length === 0) {
      router.back();
    } else {
      setPhotos(remaining);
      setCurrentIndex((i) => Math.min(i, remaining.length - 1));
    }
  };

  const handleDelete = () => {
    if (!currentPhoto) return;
    Alert.alert(
      'Move to Recently deleted?',
      'This photo will stay in Recently deleted for 30 days.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await softDeleteLibraryPhotos(db, [currentPhoto.id]);
            const remaining = photos.filter((p) => p.id !== currentPhoto.id);
            if (remaining.length === 0) {
              router.back();
            } else {
              setPhotos(remaining);
              setCurrentIndex((i) => Math.min(i, remaining.length - 1));
            }
          },
        },
      ],
    );
  };

  const handleSaveDate = async () => {
    if (!currentPhoto) return;
    const trimmed = dateText.trim();
    if (!isValidYYYYMMDD(trimmed)) {
      setDateError('Use YYYY-MM-DD format (e.g. 2026-12-18).');
      return;
    }
    await setPhotoLectureDate(db, currentPhoto.id, trimmed);
    setPhotos((prev) =>
      prev.map((p) => (p.id === currentPhoto.id ? { ...p, lectureDate: trimmed } : p)),
    );
    setDateModalOpen(false);
    setDateError(null);
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: '#000' }]}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }

  if (!currentPhoto) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: '#000' }]}>
        <Text style={[TYPE_SCALE.body, { color: '#FFFFFF', marginBottom: SPACING.md }]}>
          Photo not found.
        </Text>
        <AppButton label="Back" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close viewer"
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text style={[TYPE_SCALE.bodyBold, { color: '#FFFFFF' }]}>
            {currentPhoto.lectureDate ?? 'Unknown date'}
          </Text>
          <Text style={[TYPE_SCALE.caption, { color: 'rgba(255,255,255,0.7)' }]}>
            {currentIndex + 1} of {photos.length}
          </Text>
        </View>
        <View style={{ width: TOUCH_TARGET_MIN }} />
      </View>

      <FlatList
        data={photos}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        initialScrollIndex={currentIndex}
        getItemLayout={(_, index) => ({
          length: windowWidth,
          offset: windowWidth * index,
          index,
        })}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / windowWidth);
          if (idx >= 0 && idx < photos.length) {
            setCurrentIndex(idx);
          }
        }}
        showsHorizontalScrollIndicator={false}
        renderItem={({ item }) => (
          <ZoomablePhotoPage
            photo={item}
            cacheBuster={cacheBuster}
            reduceMotion={reduceMotion}
            pageWidth={windowWidth}
            pageHeight={pageHeight}
          />
        )}
      />

      <View style={styles.bottomBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Rotate photo"
          onPress={handleRotate}
          style={styles.actionBtn}
        >
          <Ionicons name="refresh" size={22} color="#FFFFFF" />
          <Text style={[TYPE_SCALE.caption, { color: '#FFFFFF', marginTop: 2 }]}>Rotate</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move photo to course"
          onPress={() => setMoveModalOpen(true)}
          style={styles.actionBtn}
        >
          <Ionicons name="folder-outline" size={22} color="#FFFFFF" />
          <Text style={[TYPE_SCALE.caption, { color: '#FFFFFF', marginTop: 2 }]}>Move</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share photo"
          onPress={handleShare}
          style={styles.actionBtn}
        >
          <Ionicons name="share-outline" size={22} color="#FFFFFF" />
          <Text style={[TYPE_SCALE.caption, { color: '#FFFFFF', marginTop: 2 }]}>Share</Text>
        </Pressable>

        {allowUnknownDateEdit && currentPhoto.lectureDate === null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Set lecture date"
            onPress={() => {
              setDateText(formatLocalDateYYYYMMDD(new Date()));
              setDateError(null);
              setDateModalOpen(true);
            }}
            style={styles.actionBtn}
          >
            <Ionicons name="calendar-outline" size={22} color="#FFFFFF" />
            <Text style={[TYPE_SCALE.caption, { color: '#FFFFFF', marginTop: 2 }]}>Set date</Text>
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete photo"
          onPress={handleDelete}
          style={styles.actionBtn}
        >
          <Ionicons name="trash-outline" size={22} color="#F28B82" />
          <Text style={[TYPE_SCALE.caption, { color: '#F28B82', marginTop: 2 }]}>Delete</Text>
        </Pressable>
      </View>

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
              },
            ]}
          >
            <Text style={[TYPE_SCALE.heading, { color: colors.text, marginBottom: SPACING.md }]}>
              Move photo to
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              <Pressable
                onPress={() => handleMove(null)}
                style={[styles.courseOption, { borderColor: colors.border }]}
              >
                <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>Unsorted</Text>
              </Pressable>
              {courses.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => handleMove(c.id)}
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
        visible={dateModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setDateModalOpen(false)}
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
              },
            ]}
          >
            <Text style={[TYPE_SCALE.heading, { color: colors.text, marginBottom: SPACING.md }]}>
              Set lecture date
            </Text>
            <TextField
              label="Lecture date (YYYY-MM-DD)"
              value={dateText}
              onChangeText={setDateText}
              placeholder="2026-12-18"
              error={dateError}
            />
            <View style={{ gap: SPACING.sm }}>
              <AppButton label="Save date" onPress={handleSaveDate} />
              <AppButton
                label="Cancel"
                variant="secondary"
                onPress={() => setDateModalOpen(false)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
  },
  iconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    height: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  actionBtn: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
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
});
