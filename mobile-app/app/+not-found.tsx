import { Ionicons } from '@expo/vector-icons';
import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';

export default function NotFoundScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ title: 'Không tìm thấy' }} />
      <View style={styles.content}>
        <View style={styles.icon}><Ionicons name="search-outline" size={25} color={theme.colors.green} /></View>
        <Text style={styles.title}>Không tìm thấy trang</Text>
        <Text style={styles.subtitle}>Đường dẫn có thể đã thay đổi hoặc không còn tồn tại.</Text>
        <Link href="/" style={styles.link}>Về trang chủ</Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  icon: { width: 55, height: 55, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.greenSoft },
  title: { color: theme.colors.ink, fontWeight: '800', fontSize: 20 },
  subtitle: { color: theme.colors.muted, fontSize: 12, textAlign: 'center' },
  link: { color: theme.colors.green, fontWeight: '800', marginTop: 8 },
});
