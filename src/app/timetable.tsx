import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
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
import { SlotOverlapError, SlotWithCourse } from '../data/repositories/slotsRepo';
import { Course, Weekday, WEEKDAY_NAMES, WEEKDAY_SHORT } from '../domain/types';
import { formatMinutes, parseTimeHHMM } from '../domain/utils';
import { fetchCourses } from '../features/courses/coursesService';
import { fetchActiveSlots, removeSlot, upsertSlot } from '../features/timetable/timetableService';
import { AppButton, CourseSpineRow, TextField } from '../ui/components';
import { useResponsiveLayout } from '../ui/responsive';
import { useTheme } from '../ui/theme';
import { RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from '../ui/tokens';

const WEEKDAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun display order, storing 0=Sun..6=Sat

export default function TimetableScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();

  const [courses, setCourses] = useState<Course[]>([]);
  const [slots, setSlots] = useState<SlotWithCourse[]>([]);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | undefined>(undefined);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedWeekday, setSelectedWeekday] = useState<Weekday>(1);
  const [startText, setStartText] = useState('09:00');
  const [endText, setEndText] = useState('10:00');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [activeCourses, activeSlots] = await Promise.all([
      fetchCourses(db, false),
      fetchActiveSlots(db),
    ]);
    setCourses(activeCourses);
    setSlots(activeSlots);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadData().catch((err) => console.error('Failed to load timetable:', err));
    }, [loadData]),
  );

  const openAddModal = (weekday: Weekday = 1) => {
    if (courses.length === 0) {
      Alert.alert('No active courses', 'Add a course first before scheduling class times.');
      return;
    }
    setEditingSlotId(undefined);
    setSelectedCourseId(courses[0].id);
    setSelectedWeekday(weekday);
    setStartText('09:00');
    setEndText('10:00');
    setFormError(null);
    setModalVisible(true);
  };

  const openEditModal = (slot: SlotWithCourse) => {
    setEditingSlotId(slot.id);
    setSelectedCourseId(slot.courseId);
    setSelectedWeekday(slot.weekday);
    setStartText(formatMinutes(slot.startMin));
    setEndText(formatMinutes(slot.endMin));
    setFormError(null);
    setModalVisible(true);
  };

  const handleSaveSlot = async () => {
    setFormError(null);
    const startMin = parseTimeHHMM(startText);
    const endMin = parseTimeHHMM(endText);

    if (startMin === null || endMin === null) {
      setFormError('Use 24-hour HH:MM format (e.g. 09:00, 14:30).');
      return;
    }
    if (endMin <= startMin) {
      setFormError('End time must be after start time.');
      return;
    }

    try {
      await upsertSlot(db, {
        id: editingSlotId,
        courseId: selectedCourseId,
        weekday: selectedWeekday,
        startMin,
        endMin,
      });
      setModalVisible(false);
      await loadData();
    } catch (err) {
      if (err instanceof SlotOverlapError) {
        setFormError(
          `Clashes with ${err.clashingCourseName} (${formatMinutes(err.clashingSlot.startMin)}–${formatMinutes(err.clashingSlot.endMin)}).`,
        );
      } else {
        setFormError(err instanceof Error ? err.message : 'Could not save slot.');
      }
    }
  };

  const handleDeleteSlot = async () => {
    if (!editingSlotId) return;
    await removeSlot(db, editingSlotId);
    setModalVisible(false);
    await loadData();
  };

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
        <View style={styles.topRow}>
          <Text style={[TYPE_SCALE.body, { color: colors.muted, flex: 1 }]}>
            Weekly class times used for auto-filing board photos.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add timetable slot"
            onPress={() => openAddModal(1)}
            style={({ pressed }) => [
              styles.addChip,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={[TYPE_SCALE.captionBold, { color: '#FFFFFF', marginLeft: 4 }]}>
              Add slot
            </Text>
          </Pressable>
        </View>

        {WEEKDAY_ORDER.map((day) => {
          const daySlots = slots.filter((s) => s.weekday === day);
          return (
            <View key={day} style={{ marginTop: SPACING.lg }}>
              <View style={styles.dayHeader}>
                <Text style={[TYPE_SCALE.heading, { color: colors.text }]}>
                  {WEEKDAY_NAMES[day]}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Add class on ${WEEKDAY_NAMES[day]}`}
                  onPress={() => openAddModal(day)}
                  style={{ minHeight: TOUCH_TARGET_MIN, justifyContent: 'center', paddingHorizontal: 8 }}
                >
                  <Text style={[TYPE_SCALE.captionBold, { color: colors.primary }]}>+ Add</Text>
                </Pressable>
              </View>

              {daySlots.length === 0 ? (
                <Text style={[TYPE_SCALE.caption, { color: colors.muted, marginBottom: SPACING.sm }]}>
                  No classes
                </Text>
              ) : (
                daySlots.map((slot) => (
                  <CourseSpineRow
                    key={slot.id}
                    color={slot.courseColor}
                    title={slot.courseName}
                    subtitle={`${formatMinutes(slot.startMin)} – ${formatMinutes(slot.endMin)}`}
                    rightText="Edit"
                    onPress={() => openEditModal(slot)}
                  />
                ))
              )}
            </View>
          );
        })}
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
                {editingSlotId ? 'Edit class slot' : 'Add class slot'}
              </Text>

            <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.xs }]}>
              Course
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: SPACING.md }}>
              <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                {courses.map((c) => {
                  const selected = c.id === selectedCourseId;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setSelectedCourseId(c.id)}
                      style={[
                        styles.pillOption,
                        {
                          backgroundColor: selected ? c.color : colors.chipBg,
                          borderColor: selected ? c.color : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPE_SCALE.captionBold,
                          { color: selected ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.xs }]}>
              Weekday
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: SPACING.md }}>
              <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                {WEEKDAY_ORDER.map((day) => {
                  const selected = day === selectedWeekday;
                  return (
                    <Pressable
                      key={day}
                      onPress={() => setSelectedWeekday(day)}
                      style={[
                        styles.dayChip,
                        {
                          backgroundColor: selected ? colors.primary : colors.chipBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPE_SCALE.captionBold,
                          { color: selected ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {WEEKDAY_SHORT[day]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: SPACING.md }}>
              <View style={{ flex: 1 }}>
                <TextField
                  label="Start (HH:MM)"
                  value={startText}
                  onChangeText={setStartText}
                  placeholder="09:00"
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextField
                  label="End (HH:MM)"
                  value={endText}
                  onChangeText={setEndText}
                  placeholder="10:00"
                  keyboardType="numbers-and-punctuation"
                />
              </View>
            </View>

            {formError ? (
              <Text style={[TYPE_SCALE.captionBold, { color: colors.danger, marginBottom: SPACING.sm }]}>
                {formError}
              </Text>
            ) : null}

            <View style={{ gap: SPACING.sm, marginTop: SPACING.sm }}>
              <AppButton label="Save slot" onPress={handleSaveSlot} />
              {editingSlotId ? (
                <AppButton label="Delete slot" variant="danger" onPress={handleDeleteSlot} />
              ) : null}
              <AppButton label="Cancel" variant="secondary" onPress={() => setModalVisible(false)} />
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  addChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dayHeader: {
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
  pillOption: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  dayChip: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: 48,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.thumbnail,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
