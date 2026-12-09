import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { COLORS } from '../theme/theme';

export type AppIconName =
  | 'home'
  | 'tasks'
  | 'reminders'
  | 'profile'
  | 'plus'
  | 'search'
  | 'eye'
  | 'eyeOff'
  | 'calendar'
  | 'clock'
  | 'check'
  | 'alert'
  | 'close'
  | 'chevronDown'
  | 'chevronLeft'
  | 'chevronRight'
  | 'trash'
  | 'edit'
  | 'refresh'
  | 'logout'
  | 'shield'
  | 'device'
  | 'filter';

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
}

export function AppIcon({
  name,
  size = 20,
  color = COLORS.textPrimary,
}: AppIconProps) {
  const stroke = Math.max(1.75, size * 0.1);
  const half = size * 0.5;
  const boxStyle: ViewStyle = { width: size, height: size };

  switch (name) {
    case 'home': {
      const baseStyle: ViewStyle = {
        width: size * 0.68,
        height: size * 0.48,
        marginTop: size * 0.34,
        borderWidth: stroke,
        borderColor: color,
        borderRadius: 3,
      };
      const roofStyle: ViewStyle = {
        position: 'absolute',
        top: size * 0.14,
        width: size * 0.56,
        height: size * 0.56,
        borderTopWidth: stroke,
        borderLeftWidth: stroke,
        borderColor: color,
        transform: [{ rotate: '45deg' }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={baseStyle} />
          <View style={roofStyle} />
        </View>
      );
    }
    case 'tasks': {
      const frameStyle: ViewStyle = {
        width: size * 0.78,
        height: size * 0.78,
        borderRadius: 4,
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      };
      const tickStyle: ViewStyle = {
        width: size * 0.36,
        height: size * 0.2,
        borderLeftWidth: stroke,
        borderBottomWidth: stroke,
        borderColor: color,
        transform: [{ rotate: '-45deg' }, { translateY: -1 }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={frameStyle}>
            <View style={tickStyle} />
          </View>
        </View>
      );
    }
    case 'reminders': {
      const bellStyle: ViewStyle = {
        width: size * 0.62,
        height: size * 0.62,
        borderTopLeftRadius: half,
        borderTopRightRadius: half,
        borderBottomLeftRadius: 3,
        borderBottomRightRadius: 3,
        borderWidth: stroke,
        borderColor: color,
      };
      const clapperStyle: ViewStyle = {
        width: size * 0.26,
        height: stroke,
        backgroundColor: color,
        borderRadius: 2,
        marginTop: 2,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={bellStyle} />
          <View style={clapperStyle} />
        </View>
      );
    }
    case 'profile': {
      const headStyle: ViewStyle = {
        width: size * 0.34,
        height: size * 0.34,
        borderRadius: half,
        borderWidth: stroke,
        borderColor: color,
      };
      const bodyStyle: ViewStyle = {
        width: size * 0.66,
        height: size * 0.32,
        borderTopLeftRadius: half,
        borderTopRightRadius: half,
        borderWidth: stroke,
        borderBottomWidth: 0,
        borderColor: color,
        marginTop: 2,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={headStyle} />
          <View style={bodyStyle} />
        </View>
      );
    }
    case 'plus': {
      const hBar: ViewStyle = {
        width: size * 0.64,
        height: stroke,
        backgroundColor: color,
        borderRadius: 2,
      };
      const vBar: ViewStyle = {
        position: 'absolute',
        width: stroke,
        height: size * 0.64,
        backgroundColor: color,
        borderRadius: 2,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={hBar} />
          <View style={vBar} />
        </View>
      );
    }
    case 'check': {
      const checkStyle: ViewStyle = {
        width: size * 0.56,
        height: size * 0.3,
        borderLeftWidth: stroke,
        borderBottomWidth: stroke,
        borderColor: color,
        transform: [{ rotate: '-45deg' }, { translateY: -1 }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={checkStyle} />
        </View>
      );
    }
    case 'close': {
      const barA: ViewStyle = {
        width: size * 0.64,
        height: stroke,
        backgroundColor: color,
        transform: [{ rotate: '45deg' }],
      };
      const barB: ViewStyle = {
        position: 'absolute',
        width: size * 0.64,
        height: stroke,
        backgroundColor: color,
        transform: [{ rotate: '-45deg' }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={barA} />
          <View style={barB} />
        </View>
      );
    }
    case 'chevronDown': {
      const arrowStyle: ViewStyle = {
        width: size * 0.38,
        height: size * 0.38,
        borderRightWidth: stroke,
        borderBottomWidth: stroke,
        borderColor: color,
        transform: [{ rotate: '45deg' }, { translateY: -2 }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={arrowStyle} />
        </View>
      );
    }
    case 'chevronLeft': {
      const arrowStyle: ViewStyle = {
        width: size * 0.36,
        height: size * 0.36,
        borderBottomWidth: stroke,
        borderLeftWidth: stroke,
        borderColor: color,
        transform: [{ rotate: '45deg' }, { translateX: 1 }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={arrowStyle} />
        </View>
      );
    }
    case 'chevronRight': {
      const arrowStyle: ViewStyle = {
        width: size * 0.36,
        height: size * 0.36,
        borderTopWidth: stroke,
        borderRightWidth: stroke,
        borderColor: color,
        transform: [{ rotate: '45deg' }, { translateX: -1 }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={arrowStyle} />
        </View>
      );
    }
    case 'search': {
      const lensStyle: ViewStyle = {
        width: size * 0.56,
        height: size * 0.56,
        borderRadius: half,
        borderWidth: stroke,
        borderColor: color,
        transform: [{ translateX: -2 }, { translateY: -2 }],
      };
      const handleStyle: ViewStyle = {
        position: 'absolute',
        right: size * 0.16,
        bottom: size * 0.22,
        width: size * 0.28,
        height: stroke,
        backgroundColor: color,
        transform: [{ rotate: '45deg' }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={lensStyle} />
          <View style={handleStyle} />
        </View>
      );
    }
    case 'eye':
    case 'eyeOff': {
      const lidStyle: ViewStyle = {
        width: size * 0.78,
        height: size * 0.44,
        borderRadius: half,
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      };
      const pupilStyle: ViewStyle = {
        width: size * 0.22,
        height: size * 0.22,
        borderRadius: half,
        backgroundColor: color,
      };
      const slashStyle: ViewStyle = {
        position: 'absolute',
        width: size * 0.82,
        height: stroke,
        backgroundColor: color,
        transform: [{ rotate: '-35deg' }],
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={lidStyle}>
            <View style={pupilStyle} />
          </View>
          {name === 'eyeOff' ? <View style={slashStyle} /> : null}
        </View>
      );
    }
    case 'calendar': {
      const box: ViewStyle = {
        width: size * 0.76,
        height: size * 0.68,
        marginTop: size * 0.1,
        borderRadius: 3,
        borderWidth: stroke,
        borderColor: color,
      };
      const topBar: ViewStyle = {
        position: 'absolute',
        top: size * 0.34,
        width: size * 0.72,
        height: stroke,
        backgroundColor: color,
      };
      const pinLeft: ViewStyle = {
        position: 'absolute',
        top: size * 0.1,
        left: size * 0.28,
        width: stroke,
        height: size * 0.2,
        backgroundColor: color,
      };
      const pinRight: ViewStyle = {
        position: 'absolute',
        top: size * 0.1,
        right: size * 0.28,
        width: stroke,
        height: size * 0.2,
        backgroundColor: color,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={box} />
          <View style={topBar} />
          <View style={pinLeft} />
          <View style={pinRight} />
        </View>
      );
    }
    case 'clock': {
      const ring: ViewStyle = {
        width: size * 0.78,
        height: size * 0.78,
        borderRadius: half,
        borderWidth: stroke,
        borderColor: color,
      };
      const handV: ViewStyle = {
        position: 'absolute',
        top: size * 0.26,
        width: stroke,
        height: size * 0.26,
        backgroundColor: color,
      };
      const handH: ViewStyle = {
        position: 'absolute',
        left: size * 0.48,
        width: size * 0.2,
        height: stroke,
        backgroundColor: color,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={ring} />
          <View style={handV} />
          <View style={handH} />
        </View>
      );
    }
    case 'alert': {
      const ring: ViewStyle = {
        width: size * 0.78,
        height: size * 0.78,
        borderRadius: half,
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      };
      const stem: ViewStyle = {
        width: stroke,
        height: size * 0.26,
        backgroundColor: color,
        marginBottom: 2,
      };
      const dot: ViewStyle = {
        width: stroke,
        height: stroke,
        borderRadius: stroke,
        backgroundColor: color,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={ring}>
            <View style={stem} />
            <View style={dot} />
          </View>
        </View>
      );
    }
    case 'trash': {
      const lid: ViewStyle = {
        width: size * 0.74,
        height: stroke,
        backgroundColor: color,
        marginBottom: 2,
      };
      const bin: ViewStyle = {
        width: size * 0.56,
        height: size * 0.54,
        borderWidth: stroke,
        borderTopWidth: 0,
        borderBottomLeftRadius: 3,
        borderBottomRightRadius: 3,
        borderColor: color,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={lid} />
          <View style={bin} />
        </View>
      );
    }
    case 'device': {
      const frameStyle: ViewStyle = {
        width: size * 0.54,
        height: size * 0.82,
        borderRadius: 3.5,
        borderWidth: stroke,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingBottom: size * 0.1,
      };
      const dotStyle: ViewStyle = {
        width: size * 0.14,
        height: stroke,
        borderRadius: 1,
        backgroundColor: color,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={frameStyle}>
            <View style={dotStyle} />
          </View>
        </View>
      );
    }
    case 'filter': {
      const top: ViewStyle = {
        width: size * 0.74,
        height: stroke,
        backgroundColor: color,
        borderRadius: 2,
      };
      const mid: ViewStyle = {
        width: size * 0.48,
        height: stroke,
        backgroundColor: color,
        borderRadius: 2,
        marginTop: size * 0.14,
      };
      const bot: ViewStyle = {
        width: size * 0.22,
        height: stroke,
        backgroundColor: color,
        borderRadius: 2,
        marginTop: size * 0.14,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={top} />
          <View style={mid} />
          <View style={bot} />
        </View>
      );
    }
    default: {
      const glyphStyle: ViewStyle = {
        width: size * 0.62,
        height: size * 0.62,
        borderRadius: 4,
        borderWidth: stroke,
        borderColor: color,
      };
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.box, boxStyle]}
        >
          <View style={glyphStyle} />
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
