import React from 'react';
import { Platform, View } from 'react-native';
import {
  ArrowLeft,
  ArrowRight,
  ArrowsClockwise,
  Bell,
  CalendarBlank,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  CheckCircle,
  CheckSquare,
  Clock,
  DeviceMobile,
  Envelope,
  Eye,
  EyeSlash,
  Flag,
  Globe,
  House,
  Info,
  Key,
  Laptop,
  LinkSimple,
  Lock,
  MagnifyingGlass,
  PencilSimple,
  Phone,
  Plus,
  Repeat,
  RocketLaunch,
  ShieldCheck,
  SignOut,
  SlidersHorizontal,
  Sparkle,
  Tag,
  Trash,
  User,
  WarningCircle,
  X,
} from 'phosphor-react-native';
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
  | 'checkCircle'
  | 'alert'
  | 'info'
  | 'close'
  | 'chevronDown'
  | 'chevronLeft'
  | 'chevronRight'
  | 'arrowLeft'
  | 'arrowRight'
  | 'trash'
  | 'edit'
  | 'refresh'
  | 'logout'
  | 'shield'
  | 'device'
  | 'laptop'
  | 'filter'
  | 'bell'
  | 'mail'
  | 'lock'
  | 'user'
  | 'phone'
  | 'tag'
  | 'repeat'
  | 'globe'
  | 'sliders'
  | 'flag'
  | 'sparkles'
  | 'key'
  | 'rocket'
  | 'link';

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
  filled?: boolean;
}

const ICON_COMPONENTS = {
  home: House,
  tasks: CheckSquare,
  reminders: Bell,
  profile: User,
  plus: Plus,
  search: MagnifyingGlass,
  eye: Eye,
  eyeOff: EyeSlash,
  calendar: CalendarBlank,
  clock: Clock,
  check: Check,
  checkCircle: CheckCircle,
  alert: WarningCircle,
  info: Info,
  close: X,
  chevronDown: CaretDown,
  chevronLeft: CaretLeft,
  chevronRight: CaretRight,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  trash: Trash,
  edit: PencilSimple,
  refresh: ArrowsClockwise,
  logout: SignOut,
  shield: ShieldCheck,
  device: DeviceMobile,
  laptop: Laptop,
  filter: SlidersHorizontal,
  bell: Bell,
  mail: Envelope,
  lock: Lock,
  user: User,
  phone: Phone,
  tag: Tag,
  repeat: Repeat,
  globe: Globe,
  sliders: SlidersHorizontal,
  flag: Flag,
  sparkles: Sparkle,
  key: Key,
  rocket: RocketLaunch,
  link: LinkSimple,
} as const;

export function AppIcon({
  name,
  size = 24,
  color = COLORS.textPrimary,
  filled = false,
}: AppIconProps) {
  const IconComp = ICON_COMPONENTS[name];
  return (
    <View
      accessibilityElementsHidden={Platform.OS !== 'web'}
      importantForAccessibility="no-hide-descendants"
    >
      <IconComp
        size={size}
        color={color}
        weight={filled ? 'fill' : 'regular'}
      />
    </View>
  );
}
