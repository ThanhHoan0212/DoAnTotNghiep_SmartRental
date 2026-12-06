import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';

export function Screen({ children, contentStyle }: { children: ReactNode; contentStyle?: StyleProp<ViewStyle> }) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, contentStyle]}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function PageHeading({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return (
    <View style={styles.heading}>
      {eyebrow ? <View style={styles.eyebrow}><View style={styles.dot} /><TextLabel>{eyebrow}</TextLabel></View> : null}
      <TextLabel style={styles.title}>{title}</TextLabel>
      {subtitle ? <TextLabel style={styles.subtitle}>{subtitle}</TextLabel> : null}
    </View>
  );
}

export function TextLabel({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={style}>{children}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 30 },
  heading: { gap: 8, marginBottom: 20 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.green },
  title: { color: theme.colors.ink, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: theme.colors.muted, fontSize: 14, lineHeight: 20 },
});
