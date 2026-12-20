import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SlotWithCourse } from '../../data/repositories/slotsRepo';
import { Course, WEEKDAY_NAMES } from '../../domain/types';
import { formatMinutes } from '../../domain/utils';
import {
  addCourse,
  checkUnarchiveOverlaps,
  editCourse,
  fetchCourses,
  isOnboardingCompleted,
  removeCourse,
} from '../../features/courses/coursesService';
import { fetchCourseCounts, fetchTodaySlotCounts } from '../../features/library/libraryService';
import { fetchTodaySlots } from '../../features/timetable/timetableService';
import { AppButton, CourseSpineRow, TextField } from '../../ui/components';
import { useResponsiveLayout } from '../../ui/responsive';
import { useTheme } from '../../ui/theme';
import { COURSE_PALETTE, RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from '../../ui/tokens';

export default function CoursesHomeScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();

  const [courses, setCourses] = useState<Course[]>([]);
  const [archivedCourses, setArchivedCourses] = useState<Course[]>([]);
  const [todaySlots, setTodaySlots] = useState<SlotWithCourse[]>([]);
  const [courseCounts, setCourseCounts] = useState<Record<string, number>>({});
  const [unsortedCount, setUnsortedCount] = useState(0);
  const [todayCounts, setTodayCounts] = useState<Record<string, number>>({});
  const [showArchived, setShowArchived] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [teacher, setTeacher] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>(COURSE_PALETTE[0]);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const done = await isOnboardingCompleted(db);
    if (!done) {
      const existing = await fetchCourses(db, true);
      if (existing.length === 0) {
        router.replace('/onboarding');
        return;
      }
    }
    const [all, slotsToday, counts, todayPhotoCounts] = await Promise.all([
      fetchCourses(db, true),
      fetchTodaySlots(db),
      fetchCourseCounts(db),
      fetchTodaySlotCounts(db),
    ]);
    setCourses(all.filter((c) => !c.archived));
    setArchivedCourses(all.filter((c) => c.archived));
    setTodaySlots(slotsToday);
    setCourseCounts(counts.byCourse);
    setUnsortedCount(counts.unsorted);
    setTodayCounts(todayPhotoCounts);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadData().catch((err) => console.error('Failed to load courses:', err));
    }, [loadData]),
  );

  const openCreateModal = () => {
    setEditingCourse(null);
    setName('');
    setCode('');
    setTeacher('');
    setSelectedColor(COURSE_PALETTE[courses.length % COURSE_PALETTE.length]);
    setFormError(null);
    setModalVisible(true);
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setName(course.name);
    setCode(course.code ?? '');
    setTeacher(course.teacher ?? '');
    setSelectedColor(course.color);
    setFormError(null);
    setModalVisible(true);
  };

  const handleSaveCourse = async () => {
    try {
      setFormError(null);
      if (!name.trim()) {
        setFormError('Course name is required.');
        return;
      }
      if (editingCourse) {
        await editCourse(db, editingCourse.id, {
          name,
          code: code || null,
          teacher: teacher || null,
          color: selectedColor,
        });
      } else {
        await addCourse(db, {
          name,
          code: code || null,
          teacher: teacher || null,
          color: selectedColor,
        });
      }
      setModalVisible(false);
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save course.';
      setFormError(
        msg.includes('UNIQUE') ? 'A course with that name already exists.' : msg,
      );
    }
  };

  const confirmDeleteCourse = (course: Course) => {
    Alert.alert(
      `Delete "${course.name}"?`,
      'Choose what to do with any photos filed under this course.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move photos to Unsorted',
          onPress: async () => {
            await removeCourse(db, course.id, 'move_to_unsorted');
            setModalVisible(false);
            await loadData();
          },
        },
        {
          text: 'Move to Recently deleted',
          style: 'destructive',
          onPress: async () => {
            await removeCourse(db, course.id, 'delete_photos');
            setModalVisible(false);
            await loadData();
          },
        },
      ],
    );
  };

  const handleToggleArchive = async (course: Course) => {
    if (course.archived) {
      const clashes = await checkUnarchiveOverlaps(db, course.id);
      if (clashes.length > 0) {
        const names = clashes
          .map((s) => `${s.courseName} (${formatMinutes(s.startMin)}–${formatMinutes(s.endMin)})`)
          .join(', ');
        Alert.alert(
          'Timetable overlap warning',
          `Restoring "${course.name}" creates an overlapping slot with: ${names}. Restore anyway?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Restore anyway',
              onPress: async () => {
                await editCourse(db, course.id, { archived: false });
                setModalVisible(false);
                await loadData();
              },
            },
          ],
        );
        return;
      }
    }
    await editCourse(db, course.id, { archived: !course.archived });
    setModalVisible(false);
    await loadData();
  };

  const todayName = WEEKDAY_NAMES[new Date().getDay()];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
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
        <View style={[styles.headerRow, { flexWrap: 'wrap', gap: SPACING.sm }]}>
          <Text style={[TYPE_SCALE.title, { color: colors.text }]}>A+withbro</Text>
          <View style={[styles.headerActions, { gap: SPACING.xs }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Import from gallery"
              onPress={() => router.push('/import-preview')}
              style={({ pressed }) => [
                styles.headerBtn,
                { backgroundColor: colors.chipBg, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Ionicons name="images-outline" size={18} color={colors.primary} />
              <Text style={[TYPE_SCALE.captionBold, { color: colors.primary, marginLeft: 6 }]}>
                Import
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Timetable"
              onPress={() => router.push('/timetable')}
              style={({ pressed }) => [
                styles.headerBtn,
                { backgroundColor: colors.chipBg, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Ionicons name="calendar-outline" size={18} color={colors.primary} />
              <Text style={[TYPE_SCALE.captionBold, { color: colors.primary, marginLeft: 6 }]}>
                Timetable
              </Text>
            </Pressable>
          </View>
        </View>

        <Text style={[TYPE_SCALE.heading, { color: colors.text, marginTop: SPACING.xl, marginBottom: SPACING.sm }]}>
          Today · {todayName}
        </Text>
        {todaySlots.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[TYPE_SCALE.body, { color: colors.muted }]}>
              No classes scheduled for {todayName}.
            </Text>
          </View>
        ) : (
          todaySlots.map((slot) => (
            <CourseSpineRow
              key={slot.id}
              color={slot.courseColor}
              title={slot.courseName}
              subtitle={`${formatMinutes(slot.startMin)} – ${formatMinutes(slot.endMin)}`}
              rightText={String(todayCounts[slot.courseId] ?? 0)}
              onPress={() =>
                router.push({ pathname: '/course/[id]', params: { id: slot.courseId } })
              }
            />
          ))
        )}

        <View style={styles.sectionRow}>
          <Text style={[TYPE_SCALE.heading, { color: colors.text }]}>Courses</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add course"
            onPress={openCreateModal}
            style={({ pressed }) => [
              styles.addChip,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={[TYPE_SCALE.captionBold, { color: '#FFFFFF', marginLeft: 4 }]}>
              Add course
            </Text>
          </Pressable>
        </View>

        {courses.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[TYPE_SCALE.body, { color: colors.muted }]}>
              No courses yet. Add your courses to organize board photos.
            </Text>
          </View>
        ) : (
          courses.map((course) => (
            <CourseSpineRow
              key={course.id}
              color={course.color}
              title={course.name}
              subtitle={[course.code, course.teacher].filter(Boolean).join(' · ') || null}
              rightText={String(courseCounts[course.id] ?? 0)}
              onPress={() =>
                router.push({ pathname: '/course/[id]', params: { id: course.id } })
              }
              onLongPress={() => openEditModal(course)}
            />
          ))
        )}

        <CourseSpineRow
          color={colors.muted}
          title="Unsorted"
          subtitle="These didn't match a class time. Move them to a course."
          rightText={String(unsortedCount)}
          onPress={() => router.push({ pathname: '/course/[id]', params: { id: 'unsorted' } })}
        />

        {archivedCourses.length > 0 ? (
          <View style={{ marginTop: SPACING.lg }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowArchived((prev) => !prev)}
              style={{ minHeight: TOUCH_TARGET_MIN, justifyContent: 'center' }}
            >
              <Text style={[TYPE_SCALE.captionBold, { color: colors.muted }]}>
                {showArchived ? 'Hide' : 'Show'} archived courses ({archivedCourses.length})
              </Text>
            </Pressable>
            {showArchived &&
              archivedCourses.map((course) => (
                <CourseSpineRow
                  key={course.id}
                  color={course.color}
                  title={`${course.name} (Archived)`}
                  subtitle={[course.code, course.teacher].filter(Boolean).join(' · ') || null}
                  rightText="Manage"
                  onPress={() => openEditModal(course)}
                />
              ))}
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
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
                {editingCourse ? 'Edit course' : 'New course'}
              </Text>
            <TextField
              label="Course name *"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Digital Logic"
              error={formError}
            />
            <TextField
              label="Code (optional)"
              value={code}
              onChangeText={setCode}
              placeholder="e.g. CS-204"
            />
            <TextField
              label="Teacher (optional)"
              value={teacher}
              onChangeText={setTeacher}
              placeholder="e.g. Dr. Ahmed"
            />
            <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.xs }]}>
              Spine colour
            </Text>
            <View style={styles.paletteRow}>
              {COURSE_PALETTE.map((hex) => (
                <Pressable
                  key={hex}
                  accessibilityRole="button"
                  accessibilityLabel={`Select colour ${hex}`}
                  accessibilityState={{ selected: selectedColor === hex }}
                  onPress={() => setSelectedColor(hex)}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: hex,
                      borderColor: selectedColor === hex ? colors.text : 'transparent',
                    },
                  ]}
                />
              ))}
            </View>

            <View style={{ gap: SPACING.sm, marginTop: SPACING.lg }}>
              <AppButton label="Save" onPress={handleSaveCourse} />
              {editingCourse ? (
                <>
                  <AppButton
                    label={editingCourse.archived ? 'Unarchive course' : 'Archive course'}
                    variant="secondary"
                    onPress={() => handleToggleArchive(editingCourse)}
                  />
                  <AppButton
                    label="Delete course"
                    variant="danger"
                    onPress={() => confirmDeleteCourse(editingCourse)}
                  />
                </>
              ) : null}
              <AppButton
                label="Cancel"
                variant="secondary"
                onPress={() => setModalVisible(false)}
              />
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xl,
    marginBottom: SPACING.sm,
  },
  addChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
  },
  emptyBox: {
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.lg,
    marginBottom: SPACING.sm,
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
  paletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  swatch: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
  },
});
