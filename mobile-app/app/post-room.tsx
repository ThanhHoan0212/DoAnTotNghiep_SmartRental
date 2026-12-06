import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { RoomDetail } from '@/src/types';

export default function PostRoomScreen() {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [area, setArea] = useState('');
  const [district, setDistrict] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!user || !['LANDLORD', 'ADMIN'].includes(user.role)) {
      Alert.alert('Tài khoản chủ nhà', 'Đăng tin chỉ dành cho chủ nhà và quản trị viên.');
      return;
    }
    const numericPrice = Number(price.replace(/[^\d]/g, ''));
    const numericArea = Number(area.replace(',', '.'));
    if (!title.trim() || !district.trim() || !address.trim() || numericPrice <= 0 || numericArea <= 0) {
      Alert.alert('Kiểm tra thông tin', 'Điền tiêu đề, địa chỉ, quận, giá thuê và diện tích hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      await api.post<RoomDetail>('/rooms', {
        title: title.trim(), price: numericPrice, area: numericArea, address: address.trim(), district: district.trim(),
        city: 'TP. Hồ Chí Minh', description: description.trim(),
        images: imageUrl.trim() ? [{ imageUrl: imageUrl.trim(), isPrimary: true }] : [],
      });
      Alert.alert('Đã gửi tin đăng', 'Tin phòng đã được gửi để kiểm duyệt.', [{ text: 'Xong', onPress: () => router.replace('/(tabs)/account') }]);
    } catch (error) { Alert.alert('Chưa đăng được tin', error instanceof Error ? error.message : 'Vui lòng kiểm tra lại thông tin.'); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.topbar}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={theme.colors.ink} /></Pressable><Text style={styles.topTitle}>Đăng tin phòng</Text><View style={{ width: 39 }} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.intro}><View style={styles.introIcon}><Ionicons name="home-outline" size={22} color={theme.colors.green} /></View><View style={{ flex: 1 }}><Text style={styles.introTitle}>Chia sẻ chỗ ở của bạn</Text><Text style={styles.introCopy}>Tin đăng sẽ được kiểm duyệt trước khi hiển thị.</Text></View></View>
          <Text style={styles.label}>Tiêu đề tin đăng *</Text><TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="VD: Studio sáng, gần trung tâm" placeholderTextColor="#9AA49A" />
          <View style={styles.row}><View style={{ flex: 1 }}><Text style={styles.label}>Giá thuê mỗi tháng *</Text><TextInput value={price} onChangeText={setPrice} style={styles.input} placeholder="3.500.000" placeholderTextColor="#9AA49A" keyboardType="number-pad" /></View><View style={{ flex: 0.75 }}><Text style={styles.label}>Diện tích (m²) *</Text><TextInput value={area} onChangeText={setArea} style={styles.input} placeholder="25" placeholderTextColor="#9AA49A" keyboardType="decimal-pad" /></View></View>
          <Text style={styles.label}>Quận / huyện *</Text><TextInput value={district} onChangeText={setDistrict} style={styles.input} placeholder="Bình Thạnh" placeholderTextColor="#9AA49A" />
          <Text style={styles.label}>Địa chỉ *</Text><TextInput value={address} onChangeText={setAddress} style={styles.input} placeholder="Số nhà, tên đường" placeholderTextColor="#9AA49A" />
          <Text style={styles.label}>Mô tả</Text><TextInput value={description} onChangeText={setDescription} style={[styles.input, styles.multiline]} placeholder="Mô tả tiện ích, giờ giấc, điều kiện thuê..." placeholderTextColor="#9AA49A" multiline textAlignVertical="top" />
          <Text style={styles.label}>Đường dẫn ảnh (không bắt buộc)</Text><TextInput value={imageUrl} onChangeText={setImageUrl} style={styles.input} placeholder="https://..." placeholderTextColor="#9AA49A" autoCapitalize="none" keyboardType="url" />
          <View style={styles.notice}><Ionicons name="information-circle-outline" size={17} color="#8C6C2C" /><Text style={styles.noticeText}>Tin đăng cần được duyệt trước khi xuất hiện trong kết quả tìm kiếm.</Text></View>
          <Pressable onPress={() => void submit()} disabled={busy} style={[styles.submit, busy && { opacity: 0.7 }]}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Gửi tin đăng</Text>}</Pressable>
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
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 30, gap: 9 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderRadius: 16, backgroundColor: '#EAF2E8', marginBottom: 8 },
  introIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#D9E8D4' },
  introTitle: { color: theme.colors.ink, fontSize: 13, fontWeight: '800' },
  introCopy: { color: theme.colors.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  label: { color: '#526650', fontSize: 11, fontWeight: '700', marginTop: 6 },
  input: { minHeight: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', color: theme.colors.ink, fontSize: 12 },
  row: { flexDirection: 'row', gap: 10 },
  multiline: { minHeight: 100, paddingTop: 12 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 11, borderRadius: 12, backgroundColor: '#FFF6E6', marginTop: 5 },
  noticeText: { flex: 1, color: '#846A34', fontSize: 10, lineHeight: 15 },
  submit: { minHeight: 49, alignItems: 'center', justifyContent: 'center', marginTop: 5, borderRadius: 13, backgroundColor: theme.colors.green },
  submitText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
