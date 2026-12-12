import React, { useContext, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  Modal,
  ActivityIndicator,
  useColorScheme,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { ChevronDown, Check, X, Inbox, AlertCircle } from 'lucide-react-native';
import { useApp } from './state';
import { Native } from './native';
export const light = {
  bg: '#F7F7FA',
  surface: '#FFFFFF',
  text: '#202129',
  muted: '#747581',
  border: '#E7E7EF',
  primary: '#6351E7',
  soft: '#EFECFF',
  danger: '#A33731',
};
export const dark = {
  bg: '#101114',
  surface: '#1B1C22',
  text: '#F1F0F7',
  muted: '#A2A1AF',
  border: '#30313B',
  primary: '#A497FF',
  soft: '#282239',
  danger: '#F4A9A1',
};
export function useColors() {
  const setting = useApp(s => s.theme),
    system = useColorScheme();
  return setting === 'dark' || (setting === 'system' && system === 'dark')
    ? dark
    : light;
}
export function useT() {
  const ar = useApp(s => s.language).startsWith('ar');
  return (en: string, arabic?: string) => (ar ? (arabic ?? en) : en);
}
export function Page({
  children,
  refresh,
  onRefresh,
  scrollRef,
}: React.PropsWithChildren<{ refresh?: boolean; onRefresh?: () => void;scrollRef?:React.RefObject<React.ElementRef<typeof ScrollView>|null> }>) {
  const c = useColors();
  const tabBarHeight = useContext(BottomTabBarHeightContext);
  return (
    <SafeAreaView
      edges={tabBarHeight == null ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!refresh}
                onRefresh={onRefresh}
                tintColor={c.primary}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Heading({
  title,
  subtitle,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
}) {
  const c = useColors(), ar = useApp(s => s.language).startsWith('ar');
  return (
    <View style={{ marginBottom: 24 }}>
      {eyebrow && (
        <Text style={[styles.eyebrow, { color: c.muted }]}>{eyebrow}</Text>
      )}
      <Text accessibilityRole="header" style={[styles.h1, { color: c.text, textAlign: ar ? 'right' : 'left' }]}>
        {title}
      </Text>
      {subtitle && (
        <Text style={[styles.body, { color: c.muted, marginTop: 9, textAlign: ar ? 'right' : 'left' }]}>
          {subtitle}
        </Text>
      )}
    </View>
  );
}
export function Card({
  children,
  style,
}: React.PropsWithChildren<{ style?: any }>) {
  const c = useColors();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Body({
  children,
  muted = false,
  style,
}: React.PropsWithChildren<{ muted?: boolean; style?: any }>) {
  const c = useColors(),
    ar = useApp(s => s.language).startsWith('ar');
  return (
    <Text
      style={[
        styles.body,
        {
          color: muted ? c.muted : c.text,
          writingDirection: ar ? 'rtl' : 'auto',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Title({ children }: React.PropsWithChildren) {
  const c = useColors(), ar = useApp(s => s.language).startsWith('ar');
  return (
    <Text accessibilityRole="header" style={[styles.h3, { color: c.text, textAlign: ar ? 'right' : 'left' }]}>
      {children}
    </Text>
  );
}
export function Button({
  title,
  onPress,
  secondary = false,
  busy = false,
  disabled = false,
  icon,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  busy?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? c.surface : '#6351E7',
          borderColor: secondary ? c.border : '#6351E7',
          opacity: pressed || disabled || busy ? 0.7 : 1,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={secondary ? c.primary : '#fff'}
        />
      ) : (
        icon
      )}
      <Text
        style={{
          fontSize: 15,
          fontWeight: '600',
          color: secondary ? c.text : '#fff',
          flexShrink: 1,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Input({
  label,
  value,
  onChangeText,
  multiline = false,
  secret = false,
  keyboardType,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  multiline?: boolean;
  secret?: boolean;
  keyboardType?: any;
  placeholder?: string;
  hint?: string;
}) {
  const c = useColors();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        secureTextEntry={secret}
        autoCapitalize={
          secret || keyboardType === 'email-address' ? 'none' : 'sentences'
        }
        autoCorrect={!secret}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={[
          styles.input,
          {
            backgroundColor: c.surface,
            borderColor: c.border,
            color: c.text,
            minHeight: multiline ? 110 : 49,
            textAlignVertical: multiline ? 'top' : 'center',
          },
        ]}
      />
      {hint && (
        <Text
          style={{ fontSize: 12, color: c.muted, lineHeight: 19, marginTop: 6 }}
        >
          {hint}
        </Text>
      )}
    </View>
  );
}
export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false),
    c = useColors();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[
          styles.input,
          styles.row,
          {
            borderColor: c.border,
            backgroundColor: c.surface,
            justifyContent: 'space-between',
          },
        ]}
      >
        <Text style={{ color: c.text, fontSize: 16, flexShrink: 1 }}>
          {options.find(o => o.value === value)?.label ?? 'Choose…'}
        </Text>
        <ChevronDown size={18} color={c.muted} />
      </Pressable>
      <Sheet title={label} visible={open} onClose={() => setOpen(false)}>
        {options.map(o => (
          <Pressable
            accessibilityRole="button"
            key={o.value}
            onPress={() => {
              onChange(o.value);
              setOpen(false);
            }}
            style={[styles.choice, { borderColor: c.border }]}
          >
            <Body>{o.label}</Body>
            {value === o.value && <Check size={20} color={c.primary} />}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}
export function Sheet({
  title,
  visible,
  onClose,
  children,
}: React.PropsWithChildren<{
  title: string;
  visible: boolean;
  onClose: () => void;
}>) {
  const c = useColors();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <View
          style={[
            styles.sheetHeader,
            { borderColor: c.border, backgroundColor: c.surface },
          ]}
        >
          <Text
            accessibilityRole="header"
            style={[styles.h3, { color: c.text, flex: 1, marginBottom: 0 }]}
          >
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={{ padding: 10 }}
          >
            <X color={c.text} size={22} />
          </Pressable>
        </View>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.page}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
export function Empty({ title, message }: { title: string; message: string }) {
  const c = useColors();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: c.soft }]}>
        <Inbox size={25} color={c.primary} />
      </View>
      <Title>{title}</Title>
      <Body muted style={{ textAlign: 'center' }}>
        {message}
      </Body>
    </View>
  );
}
export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <View accessibilityRole="alert" style={styles.error}>
      <AlertCircle size={18} color="#A33731" />
      <Text style={{ color: '#8D302A', fontSize: 14, flex: 1, lineHeight: 21 }}>
        {message}
      </Text>
    </View>
  );
}
export function Tag({ text }: { text: string }) {
  const c = useColors();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 6,
        backgroundColor: c.soft,
      }}
    >
      <Text style={{ fontSize: 12, color: c.primary, fontWeight: '500' }}>
        {text}
      </Text>
    </View>
  );
}
export function DateField({
  label,
  value,
  onChange,
  dateOnly = false,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  dateOnly?: boolean;
}) {
  const c = useColors(),
    t = useT();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          const selected = await Native.chooseDateTime(
            value
              ? Date.parse(dateOnly ? `${value}T12:00:00` : value)
              : Date.now(),
            !dateOnly,
          );
          if (selected !== null) {
            const date = new Date(selected);
            onChange(
              dateOnly
                ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
                : date.toISOString(),
            );
          }
        }}
        style={[
          styles.input,
          { backgroundColor: c.surface, borderColor: c.border },
        ]}
      >
        <Text style={{ color: c.text, fontSize: 16 }}>
          {value
            ? dateOnly
              ? value
              : new Date(value).toLocaleString()
            : t('Choose date & time', 'اختر التاريخ والوقت')}
        </Text>
      </Pressable>
      {value && (
        <Pressable
          onPress={() => onChange(null)}
          style={{ paddingVertical: 8 }}
        >
          <Text style={{ fontSize: 13, color: c.muted }}>
            {t('Clear date', 'مسح التاريخ')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
export const styles = StyleSheet.create({
  page: {
    padding: 22,
    paddingBottom: 38,
    gap: 0,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  h1: { fontSize: 29, fontWeight: '700', letterSpacing: -0.9, lineHeight: 38 },
  h3: { fontSize: 18, fontWeight: '600', marginBottom: 12, lineHeight: 26 },
  eyebrow: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  body: { fontSize: 16, lineHeight: 25 },
  card: { borderWidth: 0, borderRadius: 22, padding: 20, marginBottom: 16 },
  button: {
    borderWidth: 1,
    minHeight: 47,
    borderRadius: 15,
    paddingHorizontal: 15,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginVertical: 5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 16,
  },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetHeader: {
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  choice: {
    borderBottomWidth: 1,
    paddingVertical: 17,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  empty: { padding: 26, alignItems: 'center', gap: 6 },
  emptyIcon: {
    width: 53,
    height: 53,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  error: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#FFF0EC',
    padding: 14,
    borderRadius: 10,
    marginVertical: 10,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
