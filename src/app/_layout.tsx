import {
  AtkinsonHyperlegible_400Regular,
  AtkinsonHyperlegible_700Bold,
} from '@expo-google-fonts/atkinson-hyperlegible';
import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
} from '@expo-google-fonts/bricolage-grotesque';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { DATABASE_NAME, migrateDbIfNeeded } from '../data/db';
import '../features/backup/backgroundTask';
import { runStartupMaintenance } from '../features/capture/captureService';
import { ThemeProvider, useTheme } from '../ui/theme';
import { SPACING, TYPE_SCALE } from '../ui/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

function StartupMaintenanceRunner() {
  const db = useSQLiteContext();
  useEffect(() => {
    runStartupMaintenance(db).catch((err) =>
      console.warn('Startup maintenance failed:', err),
    );
  }, [db]);
  return null;
}

function LaunchSplashOverlay() {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(true);
  const containerOpacity = useSharedValue(1);
  const logoScale = useSharedValue(0.9);
  const logoOpacity = useSharedValue(0);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          setVisible(false);
          return;
        }
        logoOpacity.set(withTiming(1, { duration: 260 }));
        logoScale.set(withTiming(1, { duration: 320 }));
        containerOpacity.set(
          withDelay(
            620,
            withTiming(0, { duration: 260 }, (finished) => {
              if (finished) {
                runOnJS(setVisible)(false);
              }
            }),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setVisible(false);
      });
    return () => {
      cancelled = true;
    };
  }, [containerOpacity, logoOpacity, logoScale]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const brandStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.splashOverlay,
        { backgroundColor: colors.background },
        overlayStyle,
      ]}
    >
      <Animated.View style={[styles.brandWrap, brandStyle]}>
        <View style={[styles.logoBadge, { backgroundColor: colors.primary }]}>
          <Ionicons name="book" size={32} color="#FFFFFF" />
          <View style={[styles.accentDot, { backgroundColor: colors.accent }]} />
        </View>
        <Text style={[TYPE_SCALE.title, { color: colors.text, marginTop: SPACING.md }]}>
          A+withbro
        </Text>
        <Text style={[TYPE_SCALE.caption, { color: colors.muted, marginTop: SPACING.xs }]}>
          Lecture boards, filed by class
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

function RootNavigator() {
  const { isDark, colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ title: 'Welcome to A+withbro', headerShown: false }} />
        <Stack.Screen name="timetable" options={{ title: 'Timetable' }} />
        <Stack.Screen name="camera" options={{ title: 'Camera', headerShown: false }} />
        <Stack.Screen name="import-preview" options={{ title: 'Import photos' }} />
        <Stack.Screen name="course/[id]" options={{ title: 'Course' }} />
        <Stack.Screen name="viewer/[id]" options={{ title: 'Photo', headerShown: false }} />
        <Stack.Screen name="recently-deleted" options={{ title: 'Recently deleted' }} />
        <Stack.Screen name="backup" options={{ title: 'Google Drive Backup' }} />
      </Stack>
      <LaunchSplashOverlay />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    AtkinsonHyperlegible_400Regular,
    AtkinsonHyperlegible_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
        <StartupMaintenanceRunner />
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splashOverlay: {
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWrap: {
    alignItems: 'center',
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentDot: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
