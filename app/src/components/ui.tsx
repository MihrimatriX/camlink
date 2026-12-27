import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors, font, radius, space } from '../theme';

// ---------- Alttan açılan panel ----------

export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
  full,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  full?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Paneli kapat" />
        <View
          style={[styles.sheet, full && { flex: 1, marginTop: insets.top + 24 }, { paddingBottom: Math.max(insets.bottom, space.md), paddingLeft: insets.left, paddingRight: insets.right }]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {title}
            </Text>
            <IconBtn icon="close" onPress={onClose} label="Kapat" />
          </View>
          <ScrollView
            style={full ? { flex: 1 } : { maxHeight: 560 }}
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Düğmeler ----------

const btnColors = { primary: colors.primary, secondary: colors.raised } as const;

export function Btn({
  title,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  if (variant === 'ghost') {
    return (
      <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.ghost, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }, style]}>
        {icon ? <Ionicons name={icon as any} size={18} color={colors.accent} /> : null}
        <Text style={[styles.btnText, { color: colors.accent }]}>{title}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.btn, { backgroundColor: btnColors[variant], opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}
    >
      {icon ? <Ionicons name={icon as any} size={19} color="#fff" /> : null}
      <Text style={styles.btnText}>{title}</Text>
    </Pressable>
  );
}

/** Yuvarlak simge düğmesi: panellerde dolu, kamera görüntüsünün üstünde (`overlay`) yarı saydam. */
export function IconBtn({ icon, onPress, label, overlay }: { icon: string; onPress: () => void; label: string; overlay?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={6}
      style={({ pressed }) => [styles.iconBtn, { backgroundColor: overlay ? colors.overlay : colors.raised, opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon as any} size={21} color={colors.text} />
    </Pressable>
  );
}

// ---------- Form öğeleri ----------

/** Ayar bölümü: başlık ve içeriği tek kartta. */
export function Card({ title, icon, children }: { title: string; icon?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        {icon ? <Ionicons name={icon as any} size={19} color={colors.textMuted} /> : null}
        <Text style={styles.cardTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Label>{label}</Label> : null}
      <TextInput placeholderTextColor={colors.textMuted} selectionColor={colors.accent} style={[styles.input, style]} autoCorrect={false} {...rest} />
    </View>
  );
}

export function ToggleRow({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowText}>{label}</Text>
        {hint ? <Hint>{hint}</Hint> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.track }} thumbColor="#fff" accessibilityLabel={label} />
    </View>
  );
}

/** Seçim düğmesi: seçili olan dolu mavi. */
export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [styles.chip, selected && { backgroundColor: colors.primary }, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.chipText, selected && { color: '#fff' }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipGroup({ options, value, onChange }: { options: { value: string; label: string }[]; value?: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.chipGroup}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

// ---------- Bildirim ----------

type Toast = { id: number; text: string; tone: 'error' | 'info' };
const useToast = create<{ items: Toast[] }>(() => ({ items: [] }));
let toastId = 0;

export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++toastId;
  useToast.setState((s) => ({ items: [...s.items.slice(-2), { id, text, tone }] }));
  setTimeout(() => useToast.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), tone === 'error' ? 4000 : 2200);
}

export function ToastHost() {
  const items = useToast((s) => s.items);
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" style={[styles.toastHost, { top: insets.top + 64 }]}>
      {items.map((t) => (
        <ToastItem key={t.id} t={t} />
      ))}
    </View>
  );
}

function ToastItem({ t }: { t: Toast }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }, [a]);
  const c = t.tone === 'error' ? '#D42A38' : '#12905A';
  return (
    <Animated.View
      style={[styles.toast, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}
    >
      <View style={[styles.toastLed, { backgroundColor: c }]} />
      <Text style={styles.toastText}>{t.text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.background },
  sheetHandle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.track, marginTop: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 26, fontFamily: font.semi, letterSpacing: -0.3 },
  sheetFooter: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, paddingHorizontal: space.lg, borderRadius: radius.lg },
  btnText: { fontSize: 16, fontFamily: font.semi, color: '#fff' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.panel, borderRadius: radius.xl - 6, padding: space.lg, gap: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cardTitle: { color: colors.text, fontSize: 17, fontFamily: font.semi },
  ghost: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, paddingHorizontal: space.md },
  label: { color: colors.textMuted, fontSize: 14, fontFamily: font.semi },
  hint: { color: colors.textMuted, fontSize: 13.5, lineHeight: 19, fontFamily: font.body },
  input: {
    backgroundColor: colors.raised,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 16,
    fontFamily: font.medium,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  rowText: { color: colors.text, fontSize: 16, fontFamily: font.medium },
  chipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 11, backgroundColor: colors.raised, maxWidth: '100%' },
  chipText: { color: colors.text, fontSize: 15, fontFamily: font.medium },
  toastHost: { position: 'absolute', left: 16, right: 16, alignItems: 'center', gap: 8 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F3F4F6',
    borderRadius: radius.lg,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: 520,
  },
  toastLed: { width: 8, height: 8, borderRadius: 4 },
  toastText: { color: '#16181C', fontSize: 15, fontFamily: font.medium, flexShrink: 1 },
});
