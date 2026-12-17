import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SlotWithCourse } from '../data/repositories/slotsRepo';
import {
  CaptureTimeProbeItem,
  pickAndInspectCaptureTimes,
} from '../features/import/captureTimeTest';
import { fetchActiveSlots } from '../features/timetable/timetableService';
import { AppButton } from '../ui/components';
import { useTheme } from '../ui/theme';
import { RADIUS, SPACING, TYPE_SCALE } from '../ui/tokens';

export default function CaptureTimeTestScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();

  const [slots, setSlots] = useState<SlotWithCourse[]>([]);
  const [items, setItems] = useState<CaptureTimeProbeItem[]>([]);
  const [status, setStatus] = useState<string>('Pick photos to test EXIF DateTimeOriginal.');

  useEffect(() => {
    fetchActiveSlots(db).then(setSlots).catch(console.error);
  }, [db]);

  const handlePick = async () => {
    try {
      const res = await pickAndInspectCaptureTimes(slots);
      if (res.canceled) {
        setStatus('Picker canceled.');
        return;
      }
      setItems(res.items);
      const withOriginal = res.items.filter((i) => i.rawDateTimeOriginal).length;
      const withParsed = res.items.filter((i) => i.parsedCaptureTime).length;
      setStatus(
        `Picked ${res.items.length} photo(s): ${withOriginal} had DateTimeOriginal, ${withParsed} had a parseable capture time.`,
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to open photo picker.');
    }
  };

  const courseNameFor = (courseId: string | null) => {
    if (!courseId) return 'Unsorted (null)';
    return slots.find((s) => s.courseId === courseId)?.courseName ?? courseId;
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingHorizontal: SPACING.screenMargin,
        paddingTop: SPACING.lg,
        paddingBottom: SPACING.xxl,
      }}
    >
      <Text style={[TYPE_SCALE.body, { color: colors.muted, marginBottom: SPACING.md }]}>
        Task 1.7: Test Android Photo Picker EXIF capture times across camera photos, older gallery
        photos, and screenshots/WhatsApp images.
      </Text>

      <AppButton label="Pick photos (Photo Picker)" onPress={handlePick} />

      <Text style={[TYPE_SCALE.captionBold, { color: colors.text, marginTop: SPACING.md }]}>
        {status}
      </Text>

      <View style={{ marginTop: SPACING.lg, gap: SPACING.md }}>
        {items.map((item, idx) => (
          <View
            key={`${item.uri}-${idx}`}
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]} numberOfLines={1}>
              {item.fileName ?? `Photo #${idx + 1}`}
            </Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.muted }]} numberOfLines={1}>
              {item.width}x{item.height} · EXIF keys: {item.exifKeysCount}
            </Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.text, marginTop: SPACING.xs }]}>
              DateTimeOriginal: {item.rawDateTimeOriginal ?? 'MISSING'}
            </Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.text }]}>
              DateTime: {item.rawDateTime ?? 'MISSING'}
            </Text>
            <Text style={[TYPE_SCALE.caption, { color: colors.text }]}>
              Parsed local time:{' '}
              {item.parsedCaptureTime ? item.parsedCaptureTime.toLocaleString() : 'MISSING'}
            </Text>
            <Text style={[TYPE_SCALE.captionBold, { color: colors.primary, marginTop: SPACING.xs }]}>
              Destination: {courseNameFor(item.matchedCourseId)} ({item.lectureDate ?? 'no date'})
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.md,
  },
});
