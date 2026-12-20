import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Course, Weekday, WEEKDAY_SHORT } from '../domain/types';
import { parseTimeHHMM } from '../domain/utils';
import {
  addCourse,
  fetchCourses,
  markOnboardingCompleted,
} from '../features/courses/coursesService';
import { upsertSlot } from '../features/timetable/timetableService';
import { AppButton, CourseSpineRow, TextField } from '../ui/components';
import { useResponsiveLayout } from '../ui/responsive';
import { useTheme } from '../ui/theme';
import { COURSE_PALETTE, SPACING, TYPE_SCALE } from '../ui/tokens';

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();

  const [step, setStep] = useState<1 | 2>(1);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseName, setCourseName] = useState('');
  const [courseError, setCourseError] = useState<string | null>(null);

  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [weekday, setWeekday] = useState<Weekday>(1);
  const [startText, setStartText] = useState('09:00');
  const [endText, setEndText] = useState('10:00');
  const [slotError, setSlotError] = useState<string | null>(null);
  const [slotCount, setSlotCount] = useState(0);

  useEffect(() => {
    fetchCourses(db, false).then((list) => {
      setCourses(list);
      if (list.length > 0 && !selectedCourseId) {
        setSelectedCourseId(list[0].id);
      }
    });
  }, [db, selectedCourseId]);

  const handleAddCourse = async () => {
    setCourseError(null);
    if (!courseName.trim()) {
      setCourseError('Enter a course name.');
      return;
    }
    try {
      const created = await addCourse(db, {
        name: courseName,
        color: COURSE_PALETTE[courses.length % COURSE_PALETTE.length],
      });
      const updated = [...courses, created];
      setCourses(updated);
      if (!selectedCourseId) {
        setSelectedCourseId(created.id);
      }
      setCourseName('');
    } catch (err) {
      setCourseError(err instanceof Error ? err.message : 'Could not add course.');
    }
  };

  const handleAddSlot = async () => {
    setSlotError(null);
    if (!selectedCourseId) {
      setSlotError('Add a course first.');
      return;
    }
    const startMin = parseTimeHHMM(startText);
    const endMin = parseTimeHHMM(endText);
    if (startMin === null || endMin === null || endMin <= startMin) {
      setSlotError('Enter valid HH:MM times with end after start.');
      return;
    }
    try {
      await upsertSlot(db, {
        courseId: selectedCourseId,
        weekday,
        startMin,
        endMin,
      });
      setSlotCount((n) => n + 1);
    } catch (err) {
      setSlotError(err instanceof Error ? err.message : 'Could not add slot.');
    }
  };

  const finishOnboarding = async () => {
    await markOnboardingCompleted(db);
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: horizontalPadding,
          paddingTop: SPACING.xl,
          paddingBottom: SPACING.xxl,
          width: '100%',
          maxWidth: contentMaxWidth,
          alignSelf: 'center',
        }}
      >
        <Text style={[TYPE_SCALE.captionBold, { color: colors.primary }]}>
          STEP {step} OF 2
        </Text>
        <Text style={[TYPE_SCALE.title, { color: colors.text, marginTop: SPACING.xs }]}>
          {step === 1 ? 'Add your courses' : 'Add your timetable'}
        </Text>
        <Text style={[TYPE_SCALE.body, { color: colors.muted, marginTop: SPACING.sm, marginBottom: SPACING.xl }]}>
          {step === 1
            ? 'Each course gets its own folder for board photos.'
            : 'Photos taken during class hours will be filed automatically.'}
        </Text>

        {step === 1 ? (
          <>
            <TextField
              label="Course name"
              value={courseName}
              onChangeText={setCourseName}
              placeholder="e.g. Digital Logic"
              error={courseError}
            />
            <AppButton label="Add course" onPress={handleAddCourse} />

            <View style={{ marginTop: SPACING.lg }}>
              {courses.map((c) => (
                <CourseSpineRow key={c.id} color={c.color} title={c.name} />
              ))}
            </View>

            <View style={styles.footerActions}>
              <AppButton
                label={courses.length > 0 ? 'Next: Timetable' : 'Skip for now'}
                variant={courses.length > 0 ? 'primary' : 'secondary'}
                onPress={() => setStep(2)}
              />
              {courses.length === 0 ? null : (
                <AppButton label="Skip timetable" variant="secondary" onPress={finishOnboarding} />
              )}
            </View>
          </>
        ) : (
          <>
            {courses.length === 0 ? (
              <Text style={[TYPE_SCALE.body, { color: colors.muted, marginBottom: SPACING.lg }]}>
                No courses added yet. You can add courses and timetable slots anytime from Home.
              </Text>
            ) : (
              <>
                <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.xs }]}>
                  Selected course: {courses.find((c) => c.id === selectedCourseId)?.name ?? 'None'}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.md }}>
                  {courses.map((c) => (
                    <AppButton
                      key={c.id}
                      label={c.name}
                      variant={c.id === selectedCourseId ? 'primary' : 'secondary'}
                      onPress={() => setSelectedCourseId(c.id)}
                    />
                  ))}
                </View>

                <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.xs }]}>
                  Weekday: {WEEKDAY_SHORT[weekday]}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.md }}>
                  {([1, 2, 3, 4, 5, 6, 0] as Weekday[]).map((d) => (
                    <AppButton
                      key={d}
                      label={WEEKDAY_SHORT[d]}
                      variant={d === weekday ? 'primary' : 'secondary'}
                      onPress={() => setWeekday(d)}
                    />
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: SPACING.md }}>
                  <View style={{ flex: 1 }}>
                    <TextField label="Start (HH:MM)" value={startText} onChangeText={setStartText} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextField label="End (HH:MM)" value={endText} onChangeText={setEndText} />
                  </View>
                </View>
                {slotError ? (
                  <Text style={[TYPE_SCALE.captionBold, { color: colors.danger, marginBottom: SPACING.sm }]}>
                    {slotError}
                  </Text>
                ) : null}
                <AppButton label={`Add slot (${slotCount} added)`} onPress={handleAddSlot} />
              </>
            )}

            <View style={styles.footerActions}>
              <AppButton label="Done" onPress={finishOnboarding} />
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  footerActions: {
    marginTop: SPACING.xl,
    gap: SPACING.sm,
  },
});
