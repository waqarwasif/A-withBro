import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Reanimated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fileFor } from '../domain/filing';
import { Course, Photo } from '../domain/types';
import { saveCapturedPhoto } from '../features/capture/captureService';
import { fetchCourses } from '../features/courses/coursesService';
import { moveLibraryPhotos } from '../features/library/libraryService';
import { fetchActiveSlots } from '../features/timetable/timetableService';
import { getPhotoFileUri } from '../platform/files';
import { AppButton } from '../ui/components';
import { useResponsiveLayout } from '../ui/responsive';
import { useTheme } from '../ui/theme';
import { RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from '../ui/tokens';

export default function CameraScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [userOverrodeCourse, setUserOverrodeCourse] = useState(false);
  const [coursePickerOpen, setCoursePickerOpen] = useState(false);

  const [isCapturing, setIsCapturing] = useState(false);
  const [shotCount, setShotCount] = useState(0);
  const [lastPhoto, setLastPhoto] = useState<Photo | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  const shrinkProgress = useSharedValue(0);
  const [animThumbUri, setAnimThumbUri] = useState<string | null>(null);

  const animThumbStyle = useAnimatedStyle(() => ({
    opacity: interpolate(shrinkProgress.value, [0, 0.85, 1], [0.95, 0.7, 0]),
    transform: [
      { translateY: interpolate(shrinkProgress.value, [0, 1], [0, -280]) },
      { scale: interpolate(shrinkProgress.value, [0, 1], [1, 0.2]) },
    ],
  }));

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([fetchCourses(db, false), fetchActiveSlots(db)])
      .then(([activeCourses, activeSlots]) => {
        setCourses(activeCourses);
        if (!userOverrodeCourse) {
          setSelectedCourseId(fileFor(new Date(), activeSlots));
        }
      })
      .catch(console.error);
  }, [db, userOverrodeCourse]);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? null;

  const runShrinkAnimation = (uri: string) => {
    if (reduceMotion) return;
    setAnimThumbUri(uri);
    shrinkProgress.set(0);
    shrinkProgress.set(
      withTiming(1, { duration: 320 }, (finished) => {
        if (finished) {
          runOnJS(setAnimThumbUri)(null);
        }
      }),
    );
  };

  const handleCapture = async () => {
    if (!cameraRef.current || isCapturing) return;
    setIsCapturing(true);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      if (!pic?.uri) {
        throw new Error('Camera did not return a photo.');
      }

      const saved = await saveCapturedPhoto(
        db,
        pic.uri,
        selectedCourseId,
        new Date(),
        pic.width,
        pic.height,
      );

      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setLastPhoto(saved);
      setShotCount((c) => c + 1);
      runShrinkAnimation(getPhotoFileUri(saved.fileName));
    } catch (err) {
      Alert.alert(
        'Could not save photo',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setIsCapturing(false);
    }
  };

  const handleSelectCourse = async (courseId: string | null) => {
    setUserOverrodeCourse(true);
    setSelectedCourseId(courseId);
    setCoursePickerOpen(false);

    // PRD F3: allow changing the course before or after capture
    if (lastPhoto && lastPhoto.courseId !== courseId) {
      try {
        await moveLibraryPhotos(db, [lastPhoto.id], courseId);
        setLastPhoto({ ...lastPhoto, courseId });
      } catch (err) {
        Alert.alert('Move failed', err instanceof Error ? err.message : 'Could not update photo.');
      }
    }
  };

  if (!permission) {
    return (
      <View style={[styles.centered, { backgroundColor: '#000' }]}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: colors.background, padding: SPACING.screenMargin }]}>
        <Ionicons name="camera-outline" size={48} color={colors.primary} />
        <Text style={[TYPE_SCALE.heading, { color: colors.text, marginTop: SPACING.md, textAlign: 'center' }]}>
          Camera access needed
        </Text>
        <Text style={[TYPE_SCALE.body, { color: colors.muted, marginTop: SPACING.sm, marginBottom: SPACING.xl, textAlign: 'center' }]}>
          A+withbro uses the camera only when you photograph lecture boards.
        </Text>
        <View style={{ width: '100%', gap: SPACING.sm }}>
          <AppButton label="Allow camera" onPress={requestPermission} />
          <AppButton label="Back" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done capturing"
            onPress={() => router.back()}
            style={styles.topIconBtn}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change destination course"
            onPress={() => setCoursePickerOpen(true)}
            style={styles.courseChip}
          >
            <View
              style={[
                styles.courseDot,
                { backgroundColor: selectedCourse?.color ?? colors.muted },
              ]}
            />
            <Text style={[TYPE_SCALE.captionBold, { color: '#FFFFFF', maxWidth: 180 }]} numberOfLines={1}>
              {selectedCourse?.name ?? 'Unsorted'}
            </Text>
            <Ionicons name="chevron-down" size={16} color="#FFFFFF" style={{ marginLeft: 4 }} />
          </Pressable>

          <View style={styles.countBadge}>
            <Text style={[TYPE_SCALE.captionBold, { color: '#FFFFFF' }]}>{shotCount}</Text>
          </View>
        </View>

        {animThumbUri ? (
          <Reanimated.View pointerEvents="none" style={[styles.animThumb, animThumbStyle]}>
            <Image source={{ uri: animThumbUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          </Reanimated.View>
        ) : null}

        <View style={styles.bottomBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View last captured photo"
            onPress={() => {
              if (lastPhoto) {
                router.push({ pathname: '/viewer/[id]', params: { id: lastPhoto.id } });
              }
            }}
            style={styles.lastThumbBox}
          >
            {lastPhoto ? (
              <Image
                source={{ uri: getPhotoFileUri(lastPhoto.fileName) }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : (
              <Ionicons name="images-outline" size={22} color="rgba(255,255,255,0.6)" />
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Capture lecture board photo"
            disabled={isCapturing}
            onPress={handleCapture}
            style={({ pressed }) => [
              styles.shutterOuter,
              { opacity: isCapturing ? 0.6 : pressed ? 0.85 : 1 },
            ]}
          >
            <View style={[styles.shutterInner, { backgroundColor: colors.accent }]}>
              {isCapturing ? <ActivityIndicator color={colors.accentIcon} /> : null}
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done"
            onPress={() => router.back()}
            style={styles.doneBtn}
          >
            <Text style={[TYPE_SCALE.bodyBold, { color: '#FFFFFF' }]}>Done</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      <Modal
        visible={coursePickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCoursePickerOpen(false)}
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
              File photo under
            </Text>
            <ScrollView style={{ maxHeight: 340 }}>
              <Pressable
                onPress={() => handleSelectCourse(null)}
                style={[styles.courseOption, { borderColor: colors.border }]}
              >
                <View style={[styles.courseDot, { backgroundColor: colors.muted }]} />
                <Text style={[TYPE_SCALE.bodyBold, { color: colors.text, flex: 1 }]}>Unsorted</Text>
                {selectedCourseId === null ? (
                  <Ionicons name="checkmark" size={20} color={colors.primary} />
                ) : null}
              </Pressable>
              {courses.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => handleSelectCourse(c.id)}
                  style={[styles.courseOption, { borderColor: colors.border }]}
                >
                  <View style={[styles.courseDot, { backgroundColor: c.color }]} />
                  <Text style={[TYPE_SCALE.bodyBold, { color: colors.text, flex: 1 }]}>{c.name}</Text>
                  {selectedCourseId === c.id ? (
                    <Ionicons name="checkmark" size={20} color={colors.primary} />
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
            <AppButton
              label="Cancel"
              variant="secondary"
              style={{ marginTop: SPACING.md }}
              onPress={() => setCoursePickerOpen(false)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenMargin,
    paddingTop: SPACING.sm,
  },
  topIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0,0,0,0.65)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  courseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: SPACING.sm,
  },
  countBadge: {
    minWidth: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  animThumb: {
    alignSelf: 'center',
    width: 140,
    height: 180,
    borderRadius: RADIUS.thumbnail,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenMargin,
    paddingBottom: SPACING.lg,
  },
  lastThumbBox: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.thumbnail,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtn: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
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
    paddingVertical: SPACING.sm,
  },
});
