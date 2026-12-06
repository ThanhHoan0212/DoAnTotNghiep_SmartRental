import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { ChatMessage } from '@/src/types';

export default function ConversationScreen() {
  const { id, title, room } = useLocalSearchParams<{ id: string; title?: string; room?: string }>();
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<ScrollViewInstance>(null);

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setBusy(true);
    try { setMessages(await api.get<ChatMessage[]>(`/chat/conversations/${id}/messages?page=0`)); setError(''); }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Chưa tải được tin nhắn.'); }
    finally { if (showLoading) setBusy(false); }
  }, [id]);

  useFocusEffect(useCallback(() => {
    void load(true);
    const timer = setInterval(() => { void load(false); }, 6000);
    return () => clearInterval(timer);
  }, [load]));

  useEffect(() => { const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120); return () => clearTimeout(timer); }, [messages]);

  const send = async () => {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      const sent = await api.post<ChatMessage>(`/chat/conversations/${id}/messages`, { content });
      setMessages((items) => [...items, sent]); setDraft('');
    } catch (sendError) { Alert.alert('Chưa gửi được tin nhắn', sendError instanceof Error ? sendError.message : 'Vui lòng thử lại.'); }
    finally { setSending(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <View style={styles.topbar}>
          <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={theme.colors.ink} /></Pressable>
          <View style={styles.topCopy}><Text numberOfLines={1} style={styles.topName}>{title || 'Cuộc trò chuyện'}</Text><Text numberOfLines={1} style={styles.topRoom}>{room || 'SmartRental'}</Text></View>
          <Ionicons name="shield-checkmark-outline" size={19} color={theme.colors.green} />
        </View>
        <ScrollView ref={scrollRef} style={styles.messages} contentContainerStyle={styles.messageContent} keyboardShouldPersistTaps="handled">
          <View style={styles.notice}><Ionicons name="information-circle-outline" size={16} color="#7F8E70" /><Text style={styles.noticeText}>Không chia sẻ mã xác thực hoặc thông tin tài chính trong tin nhắn.</Text></View>
          {busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /></View> : null}
          {!busy && error ? <Text style={styles.error}>{error}</Text> : null}
          {!busy && !error && messages.length === 0 ? <Text style={styles.empty}>Bắt đầu trò chuyện về căn phòng này nhé.</Text> : null}
          {messages.map((message) => {
            const own = message.senderId === user?.id;
            return <View key={message.id} style={[styles.bubble, own ? styles.ownBubble : styles.otherBubble]}>
              <Text style={[styles.messageText, own && styles.ownText]}>{message.recalled ? 'Tin nhắn đã được thu hồi' : message.content}</Text>
              <Text style={[styles.time, own && styles.ownTime]}>{message.sentAt ? new Date(message.sentAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ''}</Text>
            </View>;
          })}
        </ScrollView>
        <View style={styles.composer}>
          <TextInput value={draft} onChangeText={setDraft} style={styles.input} placeholder="Nhập tin nhắn..." placeholderTextColor="#9AA49A" multiline maxLength={2000} />
          <Pressable onPress={() => void send()} disabled={sending || !draft.trim()} style={[styles.send, (!draft.trim() || sending) && styles.sendDisabled]} accessibilityRole="button" accessibilityLabel="Gửi tin nhắn">
            {sending ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Ionicons name="arrow-up" size={20} color="#FFFFFF" />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  topbar: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: theme.colors.line, backgroundColor: '#FFFFFF' },
  back: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background },
  topCopy: { flex: 1, gap: 3 },
  topName: { color: theme.colors.ink, fontSize: 13, fontWeight: '800' },
  topRoom: { color: theme.colors.green, fontSize: 10, fontWeight: '600' },
  messages: { flex: 1 },
  messageContent: { padding: 16, paddingBottom: 24, gap: 10 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, backgroundColor: '#EDF2E7', borderRadius: 12, marginBottom: 8 },
  noticeText: { flex: 1, color: '#7F8A74', fontSize: 10, lineHeight: 14 },
  loading: { padding: 25, alignItems: 'center' },
  error: { color: theme.colors.red, fontSize: 11, textAlign: 'center', padding: 12 },
  empty: { textAlign: 'center', color: theme.colors.muted, fontSize: 12, padding: 16 },
  bubble: { maxWidth: '82%', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 15, gap: 4 },
  ownBubble: { alignSelf: 'flex-end', backgroundColor: theme.colors.green, borderBottomRightRadius: 5 },
  otherBubble: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line, borderBottomLeftRadius: 5 },
  messageText: { color: theme.colors.ink, fontSize: 13, lineHeight: 19 },
  ownText: { color: '#FFFFFF' },
  time: { color: '#98A197', fontSize: 9, alignSelf: 'flex-end' },
  ownTime: { color: '#D1E3D3' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.colors.line, backgroundColor: '#FFFFFF' },
  input: { flex: 1, maxHeight: 112, minHeight: 43, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 15, backgroundColor: theme.colors.background, color: theme.colors.ink, fontSize: 12 },
  send: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: theme.colors.green },
  sendDisabled: { backgroundColor: '#A9B9A7' },
});
