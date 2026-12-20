import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RECENTLY_DELETED_DAYS } from '../data/repositories/photosRepo';
import { Photo } from '../domain/types';
import {
  fetchRecentlyDeleted,
  permanentlyDeleteLibraryPhotos,
  restoreLibraryPhotos,
} from '../features/library/libraryService';
import { getPhotoFileUri } from '../platform/files';
import { AppButton } from '../ui/components';
import { useResponsiveLayout } from '../ui/responsive';
import { useTheme } from '../ui/theme';
import { RADIUS, SPACING, TYPE_SCALE } from '../ui/tokens';

function daysRemaining(deletedAt: number | null): number {
  if (!deletedAt) return RECENTLY_DELETED_DAYS;
  const elapsedDays = (Date.now() - deletedAt) / (24 * 60 * 60 * 1000);
  return Math.max(0, Math.ceil(RECENTLY_DELETED_DAYS - elapsedDays));
}

export default function RecentlyDeletedScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();
  const [photos, setPhotos] = useState<Photo[]>([]);

  const loadData = useCallback(async () => {
    setPhotos(await fetchRecentlyDeleted(db));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadData().catch(console.error);
    }, [loadData]),
  );

  const handleRestore = async (photo: Photo) => {
    await restoreLibraryPhotos(db, [photo.id]);
    await loadData();
  };

  const handleDeleteForever = (photo: Photo) => {
    Alert.alert('Delete permanently?', 'This photo cannot be recovered.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete forever',
        style: 'destructive',
        onPress: async () => {
          await permanentlyDeleteLibraryPhotos(db, [photo.id]);
          await loadData();
        },
      },
    ]);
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
      <Text style={[TYPE_SCALE.body, { color: colors.muted, marginBottom: SPACING.lg }]}>
        Photos here are automatically purged 30 days after deletion when the app starts.
      </Text>

      {photos.length === 0 ? (
        <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[TYPE_SCALE.body, { color: colors.muted }]}>Recently deleted is empty.</Text>
        </View>
      ) : (
        photos.map((photo) => (
          <View
            key={photo.id}
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Image
              source={{ uri: getPhotoFileUri(photo.fileName) }}
              style={styles.thumb}
              contentFit="cover"
            />
            <View style={{ flex: 1, marginLeft: SPACING.md }}>
              <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]}>
                {photo.lectureDate ?? 'Unknown date'}
              </Text>
              <Text style={[TYPE_SCALE.caption, { color: colors.muted, marginBottom: SPACING.sm }]}>
                {daysRemaining(photo.deletedAt)} day(s) remaining
              </Text>
              <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                <AppButton
                  label="Restore"
                  variant="secondary"
                  style={{ flex: 1 }}
                  onPress={() => handleRestore(photo)}
                />
                <AppButton
                  label="Delete"
                  variant="danger"
                  style={{ flex: 1 }}
                  onPress={() => handleDeleteForever(photo)}
                />
              </View>
            </View>
          </View>
        ))
      )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  emptyBox: {
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.lg,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  thumb: {
    width: 72,
    height: 96,
    borderRadius: RADIUS.thumbnail,
  },
});
