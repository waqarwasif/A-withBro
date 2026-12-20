import { useWindowDimensions } from 'react-native';
import { SPACING } from './tokens';

export const TABLET_BREAKPOINT = 600;
export const SMALL_PHONE_BREAKPOINT = 360;
export const MAX_CONTENT_WIDTH = 680;

export interface ResponsiveLayout {
  width: number;
  height: number;
  isSmallPhone: boolean;
  isTablet: boolean;
  horizontalPadding: number;
  contentMaxWidth: number | undefined;
  gridColumns: number;
}

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isSmallPhone = width < SMALL_PHONE_BREAKPOINT;
  const isTablet = width >= TABLET_BREAKPOINT;

  return {
    width,
    height,
    isSmallPhone,
    isTablet,
    horizontalPadding: isSmallPhone ? 14 : SPACING.screenMargin,
    contentMaxWidth: isTablet ? MAX_CONTENT_WIDTH : undefined,
    gridColumns: width >= 720 ? 3 : 2,
  };
}
