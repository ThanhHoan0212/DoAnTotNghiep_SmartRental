import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { formatCompactPrice } from '@/src/lib/format';
import { theme } from '@/src/theme';
import type { Contract } from '@/src/types';

function dateAfter(days: number) {
  const date = new Date(); date.setDate(date.getDate() + days); return date.toISOString().slice(0, 10);
}

export default function ContractRequestScreen() {
  const { roomId, rent, title } = useLocalSearchParams<{ roomId: string; rent?: string; title?: string }>();
  const { user } = useAuth();
  const [startDate, setStartDate] = useState(dateAfter(7));
  const [endDate, setEndDate] = useState(dateAfter(187));
  const [deposit, setDeposit] = useState('');
  const [terms, setTerms] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!user) { Alert.alert('Đăng nhập trước', 'Đăng nhập để gửi yêu cầu thuê phòng.', [{ text: 'Để sau', style: 'cancel' }, { text: 'Đăng nhập', onPress: () => router.push('/login') }]); return; }
    if (user.role !== 'TENANT') { Alert.alert('Tài khoản người thuê', 'Chỉ tài khoản người thuê mới gửi yêu cầu thuê phòng.'); return; }
    const parsedDeposit = deposit.trim() ? Number(deposit.replace(/[^\d]/g, '')) : undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate <= startDate) {
      Alert.alert('Ngày thuê chưa hợp lệ', 'Dùng định dạng YYYY-MM-DD và chọn ngày kết thúc sau ngày bắt đầu.'); return;
    }
    setBusy(true);
    try {
      await api.post<Contract>('/contracts', { roomId, startDate, endDate, depositAmount: parsedDeposit, terms: terms.trim() || undefined });
      Alert.alert('Đã gửi yêu cầu', 'Chủ nhà sẽ xem và phản hồi yêu cầu thuê của bạn.', [{ text: 'Xem hợp đồng', onPress: () => router.replace('/contracts') }]);
    } catch (error) { Alert.alert('Chưa gửi được yêu cầu', error instanceof Error ? error.message : 'Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.topbar}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={theme.colors.ink} /></Pressable><Text style={styles.topTitle}>Yêu cầu thuê phòng</Text><View style={{ width: 39 }} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.roomCard}><View style={styles.roomIcon}><Ionicons name="home-outline" size={20} color={theme.colors.green} /></View><View style={{ flex: 1 }}><Text numberOfLines={2} style={styles.roomTitle}>{title || 'Phòng trọ'}</Text><Text style={styles.roomRent}>{formatCompactPrice(Number(rent))}</Text></View></View>
          <View style={styles.explainer}><Ionicons name="information-circle-outline" size={18} color="#8B7139" /><Text style={styles.explainerText}>Yêu cầu sẽ được gửi tới chủ nhà. Chưa có khoản thanh toán nào được thực hiện ở bước này.</Text></View>
          <Text style={styles.label}>Ngày bắt đầu (YYYY-MM-DD) *</Text><TextInput value={startDate} onChangeText={setStartDate} style={styles.input} placeholder="2026-12-12" placeholderTextColor="#9AA49A" autoCapitalize="none" />
          <Text style={styles.label}>Ngày kết thúc (YYYY-MM-DD) *</Text><TextInput value={endDate} onChangeText={setEndDate} style={styles.input} placeholder="2027-06-12" placeholderTextColor="#9AA49A" autoCapitalize="none" />
          <Text style={styles.label}>Tiền đặt cọc dự kiến</Text><TextInput value={deposit} onChangeText={setDeposit} style={styles.input} placeholder={`Mặc định một tháng tiền phòng (${rent || '0'} đ)`} placeholderTextColor="#9AA49A" keyboardType="number-pad" />
          <Text style={styles.label}>Lời nhắn cho chủ nhà</Text><TextInput value={terms} onChangeText={setTerms} style={[styles.input, styles.multiline]} placeholder="Cho chủ nhà biết thêm về kế hoạch thuê của bạn..." placeholderTextColor="#9AA49A" multiline textAlignVertical="top" />
          <Pressable onPress={() => void submit()} disabled={busy} style={[styles.submit, busy && { opacity: 0.7 }]}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Gửi yêu cầu thuê</Text>}</Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  topbar: { height: 54, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 39, height: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#FFFFFF' },
  topTitle: { color: theme.colors.ink, fontSize: 14, fontWeight: '800' },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 10 },
  roomCard: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line, marginBottom: 3 },
  roomIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: theme.colors.greenSoft },
  roomTitle: { color: theme.colors.ink, fontWeight: '700', fontSize: 12, lineHeight: 17 },
  roomRent: { color: theme.colors.green, fontWeight: '800', fontSize: 11, marginTop: 4 },
  explainer: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, backgroundColor: '#FFF5E2', borderRadius: 13, marginBottom: 4 },
  explainerText: { flex: 1, color: '#786739', fontSize: 10, lineHeight: 15 },
  label: { color: '#526650', fontSize: 11, fontWeight: '700', marginTop: 5 },
  input: { minHeight: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', color: theme.colors.ink, fontSize: 12 },
  multiline: { minHeight: 94, paddingTop: 12 },
  submit: { minHeight: 49, alignItems: 'center', justifyContent: 'center', marginTop: 7, borderRadius: 13, backgroundColor: theme.colors.green },
  submitText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
