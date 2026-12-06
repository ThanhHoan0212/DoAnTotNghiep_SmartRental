import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState } from '@/src/components/RoomCard';
import { PageHeading, Screen } from '@/src/components/Screen';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { ChatConversation } from '@/src/types';

export default function ChatListScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<ChatConversation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!user) { setItems([]); setBusy(false); return; }
    setBusy(true); setError('');
    try { setItems(await api.get<ChatConversation[]>('/chat/conversations')); }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Chưa tải được cuộc trò chuyện.'); }
    finally { setBusy(false); }
  }, [user]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <Screen contentStyle={styles.screen}>
      <PageHeading eyebrow="KẾT NỐI AN TOÀN" title="Tin nhắn" subtitle="Trao đổi trực tiếp với chủ nhà về phòng bạn quan tâm." />
      {!user ? <View style={styles.guest}><View style={styles.guestIcon}><Ionicons name="chatbubble-ellipses-outline" size={24} color={theme.colors.green} /></View><Text style={styles.guestTitle}>Đăng nhập để nhắn tin</Text><Text style={styles.guestCopy}>Mở chi tiết phòng để bắt đầu trò chuyện với chủ nhà.</Text><Pressable onPress={() => router.push('/login')} style={styles.button}><Text style={styles.buttonText}>Đăng nhập</Text></Pressable></View> : null}
      {user && busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.muted}>Đang tải tin nhắn...</Text></View> : null}
      {user && error ? <Pressable onPress={() => void load()} style={styles.error}><Text style={styles.errorText}>{error}</Text><Text style={styles.retry}>Thử lại</Text></Pressable> : null}
      {user && !busy && !error && items.length === 0 ? <EmptyState title="Chưa có cuộc trò chuyện" subtitle="Từ trang chi tiết phòng, chạm Liên hệ để nhắn cho chủ nhà." icon="chatbubble-ellipses-outline" /> : null}
      {user && items.map((item) => (
        <Pressable key={item.id} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id, title: item.otherUserName, room: item.roomTitle } })} style={styles.row}>
          <View style={styles.avatar}><Text style={styles.initial}>{item.otherUserName?.[0]?.toUpperCase() || 'S'}</Text></View>
          <View style={styles.rowBody}><View style={styles.rowTop}><Text numberOfLines={1} style={styles.name}>{item.otherUserName}</Text><Text style={styles.date}>{item.updatedAt ? new Date(item.updatedAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : ''}</Text></View><Text numberOfLines={1} style={styles.roomName}>{item.roomTitle || 'Trao đổi phòng trọ'}</Text><Text numberOfLines={1} style={styles.preview}>Chạm để xem cuộc trò chuyện</Text></View>
          <Ionicons name="chevron-forward" size={17} color="#94A092" />
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 14, gap: 12 },
  guest: { alignItems: 'center', padding: 24, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', gap: 10 },
  guestIcon: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: theme.colors.greenSoft },
  guestTitle: { color: theme.colors.ink, fontSize: 16, fontWeight: '800' },
  guestCopy: { color: theme.colors.muted, textAlign: 'center', fontSize: 12, lineHeight: 18 },
  button: { alignSelf: 'stretch', minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 3, borderRadius: 12, backgroundColor: theme.colors.green },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  loading: { padding: 26, alignItems: 'center', gap: 9 },
  muted: { color: theme.colors.muted, fontSize: 11 },
  error: { padding: 14, borderRadius: 14, backgroundColor: '#FFF0ED', gap: 7 },
  errorText: { color: theme.colors.red, fontSize: 12 },
  retry: { color: theme.colors.green, fontSize: 12, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line },
  avatar: { width: 47, height: 47, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: '#E6EFE2' },
  initial: { color: theme.colors.green, fontSize: 17, fontWeight: '800' },
  rowBody: { flex: 1, gap: 4 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { flex: 1, color: theme.colors.ink, fontSize: 13, fontWeight: '800' },
  date: { color: '#97A197', fontSize: 9 },
  roomName: { color: theme.colors.green, fontSize: 10, fontWeight: '700' },
  preview: { color: theme.colors.muted, fontSize: 10 },
});
