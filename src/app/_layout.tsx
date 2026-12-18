import {
  AtkinsonHyperlegible_400Regular,
  AtkinsonHyperlegible_700Bold,
} from '@expo-google-fonts/atkinson-hyperlegible';
import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
} from '@expo-google-fonts/bricolage-grotesque';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DATABASE_NAME, migrateDbIfNeeded } from '../data/db';
import '../features/backup/backgroundTask';
import { runStartupMaintenance } from '../features/capture/captureService';
import { ThemeProvider, useTheme } from '../ui/theme';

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

function RootNavigator() {
  const { isDark, colors } = useTheme();
  return (
    <>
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
        <Stack.Screen name="capture-time-test" options={{ title: 'Capture-Time Test (M1)' }} />
      </Stack>
    </>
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
