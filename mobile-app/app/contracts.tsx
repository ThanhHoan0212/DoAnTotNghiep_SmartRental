import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { api, resolveMediaUrl } from '@/src/lib/api';
import { formatCompactPrice } from '@/src/lib/format';
import { theme } from '@/src/theme';
import type { Contract, PageResponse } from '@/src/types';

const statusInfo: Record<string, { label: string; color: string; bg: string }> = {
  PENDING: { label: 'Chờ chủ nhà duyệt', color: '#A06A16', bg: '#FFF2DC' },
  AWAITING_DEPOSIT: { label: 'Chờ đặt cọc', color: '#8A671B', bg: '#FFF3D5' },
  AWAITING_SIGNATURES: { label: 'Chờ ký hợp đồng', color: '#566AA0', bg: '#EEF1FA' },
  ACTIVE: { label: 'Đang hiệu lực', color: theme.colors.green, bg: '#E7F4EA' },
  REJECTED: { label: 'Đã từ chối', color: '#A9473D', bg: '#FCEFED' },
  EXPIRED: { label: 'Đã hết hạn', color: '#778077', bg: '#EEF0EC' },
  TERMINATED: { label: 'Đã thanh lý', color: '#778077', bg: '#EEF0EC' },
  CANCELLED: { label: 'Đã hủy', color: '#778077', bg: '#EEF0EC' },
};

export default function ContractsScreen() {
  const { user } = useAuth();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) { setContracts([]); return; }
    setBusy(true); setError('');
    try {
      const endpoint = user.role === 'TENANT' ? '/contracts/tenant?page=0&size=30' : '/contracts/landlord?page=0&size=30';
      const page = await api.get<PageResponse<Contract>>(endpoint);
      setContracts(page.content || []);
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Chưa tải được hợp đồng.'); }
    finally { setBusy(false); }
  }, [user]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const updateStatus = (contract: Contract, status: 'AWAITING_DEPOSIT' | 'REJECTED' | 'CANCELLED') => {
    const message = status === 'AWAITING_DEPOSIT' ? 'Chấp nhận yêu cầu thuê và chuyển sang bước đặt cọc?' : status === 'REJECTED' ? 'Từ chối yêu cầu thuê phòng này?' : 'Hủy yêu cầu thuê phòng này?';
    Alert.alert('Cập nhật yêu cầu', message, [
      { text: 'Để sau', style: 'cancel' },
      { text: 'Xác nhận', style: status === 'REJECTED' || status === 'CANCELLED' ? 'destructive' : 'default', onPress: async () => {
        try { await apiRequestPatch(contract.id, status); await load(); }
        catch (error) { Alert.alert('Chưa cập nhật được', error instanceof Error ? error.message : 'Vui lòng thử lại.'); }
      } },
    ]);
  };

  const apiRequestPatch = (id: string, status: string) => api.patch<Contract>(`/contracts/${id}/status`, { status });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topbar}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={theme.colors.ink} /></Pressable><View style={{ flex: 1 }}><Text style={styles.topTitle}>Hợp đồng thuê</Text><Text style={styles.topSubtitle}>Theo dõi yêu cầu thuê và thỏa thuận</Text></View></View>
      <ScrollView contentContainerStyle={styles.content}>
        {!user ? <View style={styles.guest}><Ionicons name="document-text-outline" size={25} color={theme.colors.green} /><Text style={styles.emptyTitle}>Đăng nhập để xem hợp đồng</Text><Pressable onPress={() => router.push('/login')} style={styles.button}><Text style={styles.buttonText}>Đăng nhập</Text></Pressable></View> : null}
        {user && busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.muted}>Đang tải hợp đồng...</Text></View> : null}
        {user && error ? <Pressable onPress={() => void load()} style={styles.error}><Text style={styles.errorText}>{error}</Text><Text style={styles.retry}>Thử lại</Text></Pressable> : null}
        {user && !busy && !error && contracts.length === 0 ? <View style={styles.guest}><View style={styles.emptyIcon}><Ionicons name="document-text-outline" size={23} color={theme.colors.green} /></View><Text style={styles.emptyTitle}>Chưa có hợp đồng</Text><Text style={styles.muted}>{user.role === 'TENANT' ? 'Gửi yêu cầu thuê từ trang chi tiết phòng.' : 'Yêu cầu thuê của khách sẽ hiển thị tại đây.'}</Text><Pressable onPress={() => router.replace('/search')}><Text style={styles.retry}>Tìm phòng trọ</Text></Pressable></View> : null}
        {user && contracts.map((contract) => {
          const status = statusInfo[contract.status] || statusInfo.PENDING;
          const isLandlord = user.role === 'LANDLORD' || user.role === 'ADMIN';
          return <View key={contract.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={[styles.contractIcon, { backgroundColor: status.bg }]}><Ionicons name="document-text-outline" size={19} color={status.color} /></View>
              <View style={{ flex: 1 }}><Text style={styles.code}>{contract.contractCode || 'Yêu cầu thuê'}</Text><Text style={styles.date}>Tạo ngày {contract.createdAt ? new Date(contract.createdAt).toLocaleDateString('vi-VN') : '—'}</Text></View>
              <View style={[styles.status, { backgroundColor: status.bg }]}><Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text></View>
            </View>
            <Text style={styles.roomTitle}>{contract.roomTitle || 'Phòng trọ'}</Text>
            <Text style={styles.address}>{contract.roomAddress || 'TP. Hồ Chí Minh'}</Text>
            <View style={styles.rule} />
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Tiền thuê</Text><Text style={styles.detailValue}>{formatCompactPrice(contract.monthlyRent)}</Text></View>
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Tiền cọc</Text><Text style={styles.detailValue}>{formatCompactPrice(contract.depositAmount)}</Text></View>
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Thời hạn</Text><Text style={styles.detailValue}>{contract.startDate} — {contract.endDate}</Text></View>
            <Text style={styles.party}>{isLandlord ? `Người thuê: ${contract.tenantName || '—'}` : `Chủ nhà: ${contract.landlordName || '—'}`}</Text>
            {contract.terms ? <Text style={styles.terms} numberOfLines={3}>{contract.terms}</Text> : null}
            {isLandlord && contract.status === 'PENDING' ? <View style={styles.actions}><Pressable onPress={() => updateStatus(contract, 'REJECTED')} style={styles.reject}><Text style={styles.rejectText}>Từ chối</Text></Pressable><Pressable onPress={() => updateStatus(contract, 'AWAITING_DEPOSIT')} style={styles.accept}><Text style={styles.acceptText}>Chấp nhận</Text></Pressable></View> : null}
            {!isLandlord && contract.status === 'PENDING' ? <Pressable onPress={() => updateStatus(contract, 'CANCELLED')} style={styles.cancel}><Text style={styles.rejectText}>Hủy yêu cầu</Text></Pressable> : null}
            {contract.status === 'AWAITING_DEPOSIT' && !isLandlord ? <Text style={styles.paymentNote}>Tiếp tục thanh toán qua cổng VNPAY trên hệ thống.</Text> : null}
          </View>;
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  topbar: { minHeight: 60, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: theme.colors.line },
  back: { width: 38, height: 38, borderRadius: 13, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: theme.colors.ink, fontWeight: '800', fontSize: 14 },
  topSubtitle: { color: theme.colors.muted, fontSize: 10, marginTop: 2 },
  content: { padding: 18, paddingBottom: 32, gap: 13 },
  guest: { alignItems: 'center', padding: 23, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', gap: 10 },
  emptyIcon: { width: 51, height: 51, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.greenSoft, borderRadius: 16 },
  emptyTitle: { color: theme.colors.ink, fontSize: 15, fontWeight: '800' },
  button: { alignSelf: 'stretch', minHeight: 43, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green, borderRadius: 11 },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  loading: { alignItems: 'center', padding: 28, gap: 9 },
  muted: { color: theme.colors.muted, fontSize: 11, textAlign: 'center', lineHeight: 17 },
  error: { padding: 14, borderRadius: 13, backgroundColor: '#FFF0ED', gap: 7 },
  errorText: { color: theme.colors.red, fontSize: 12 },
  retry: { color: theme.colors.green, fontSize: 12, fontWeight: '800' },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', gap: 9 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  contractIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  code: { color: theme.colors.ink, fontSize: 11, fontWeight: '800' },
  date: { color: '#98A197', fontSize: 9, marginTop: 3 },
  status: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, maxWidth: 130 },
  statusText: { fontSize: 9, fontWeight: '800', textAlign: 'center' },
  roomTitle: { color: theme.colors.ink, fontWeight: '800', fontSize: 14, marginTop: 4 },
  address: { color: theme.colors.muted, fontSize: 10 },
  rule: { height: 1, backgroundColor: '#EDF0EA', marginVertical: 2 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  detailLabel: { color: theme.colors.muted, fontSize: 10 },
  detailValue: { color: theme.colors.ink, fontWeight: '700', fontSize: 10, textAlign: 'right' },
  party: { color: '#5F745D', fontSize: 10, fontWeight: '700', marginTop: 2 },
  terms: { color: theme.colors.muted, backgroundColor: '#F7F8F5', padding: 10, borderRadius: 10, fontSize: 10, lineHeight: 15 },
  actions: { flexDirection: 'row', gap: 9, marginTop: 3 },
  reject: { flex: 1, minHeight: 41, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FCEFED', borderRadius: 11 },
  rejectText: { color: theme.colors.red, fontSize: 11, fontWeight: '800' },
  accept: { flex: 1.3, minHeight: 41, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green, borderRadius: 11 },
  acceptText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  cancel: { alignSelf: 'flex-end', paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#FCEFED', borderRadius: 10 },
  paymentNote: { color: '#8D6927', fontSize: 10, lineHeight: 15, padding: 9, borderRadius: 10, backgroundColor: '#FFF5DE' },
});
