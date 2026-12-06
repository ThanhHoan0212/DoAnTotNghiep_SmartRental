import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { theme } from '@/src/theme';

export default function RegisterScreen() {
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'TENANT' | 'LANDLORD'>('TENANT');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!fullName.trim() || !email.trim() || !password) { Alert.alert('Thiếu thông tin', 'Điền họ tên, email và mật khẩu để tạo tài khoản.'); return; }
    if (password.length < 8) { Alert.alert('Mật khẩu chưa đủ dài', 'Mật khẩu cần có ít nhất 8 ký tự.'); return; }
    setBusy(true);
    try { await register({ fullName: fullName.trim(), email: email.trim(), password, phone: phone.trim() || undefined, role }); router.replace('/(tabs)'); }
    catch (error) { Alert.alert('Chưa tạo được tài khoản', error instanceof Error ? error.message : 'Vui lòng kiểm tra thông tin và thử lại.'); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={19} color={theme.colors.ink} /><Text style={styles.backText}>Quay lại</Text></Pressable>
          <View style={styles.brandMark}><Ionicons name="business" size={22} color="#fff" /></View>
          <Text style={styles.eyebrow}>BẮT ĐẦU CÙNG SMARTRENTAL</Text>
          <Text style={styles.title}>Tạo tài khoản</Text>
          <Text style={styles.subtitle}>Chọn vai trò phù hợp để bắt đầu sử dụng.</Text>

          <View style={styles.roleRow}>
            <Pressable onPress={() => setRole('TENANT')} style={[styles.roleCard, role === 'TENANT' && styles.roleActive]}>
              <Ionicons name="search-outline" size={19} color={role === 'TENANT' ? theme.colors.green : theme.colors.muted} /><Text style={[styles.roleLabel, role === 'TENANT' && styles.roleLabelActive]}>Người thuê</Text>
            </Pressable>
            <Pressable onPress={() => setRole('LANDLORD')} style={[styles.roleCard, role === 'LANDLORD' && styles.roleActive]}>
              <Ionicons name="key-outline" size={19} color={role === 'LANDLORD' ? theme.colors.green : theme.colors.muted} /><Text style={[styles.roleLabel, role === 'LANDLORD' && styles.roleLabelActive]}>Chủ nhà</Text>
            </Pressable>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>Họ và tên</Text><View style={styles.inputWrap}><Ionicons name="person-outline" size={17} color="#829082" /><TextInput value={fullName} onChangeText={setFullName} style={styles.input} placeholder="Nguyễn Minh Anh" placeholderTextColor="#A1AAA1" autoComplete="name" /></View>
            <Text style={styles.label}>Email</Text><View style={styles.inputWrap}><Ionicons name="mail-outline" size={17} color="#829082" /><TextInput value={email} onChangeText={setEmail} style={styles.input} placeholder="ten@email.com" placeholderTextColor="#A1AAA1" keyboardType="email-address" autoCapitalize="none" autoComplete="email" /></View>
            <Text style={styles.label}>Số điện thoại <Text style={styles.optional}>(không bắt buộc)</Text></Text><View style={styles.inputWrap}><Ionicons name="call-outline" size={17} color="#829082" /><TextInput value={phone} onChangeText={setPhone} style={styles.input} placeholder="090..." placeholderTextColor="#A1AAA1" keyboardType="phone-pad" autoComplete="tel" /></View>
            <Text style={styles.label}>Mật khẩu</Text><View style={styles.inputWrap}><Ionicons name="lock-closed-outline" size={17} color="#829082" /><TextInput value={password} onChangeText={setPassword} style={styles.input} placeholder="Ít nhất 8 ký tự" placeholderTextColor="#A1AAA1" secureTextEntry autoComplete="new-password" /></View>
            <Pressable onPress={() => void submit()} disabled={busy} style={[styles.submit, busy && { opacity: 0.7 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Tạo tài khoản</Text>}</Pressable>
          </View>
          <View style={styles.footer}><Text style={styles.footerText}>Đã có tài khoản?</Text><Pressable onPress={() => router.push('/login')}><Text style={styles.footerLink}> Đăng nhập</Text></Pressable></View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { flexGrow: 1, padding: 24, paddingTop: 12, paddingBottom: 30 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 22, alignSelf: 'flex-start' },
  backText: { color: theme.colors.ink, fontSize: 12, fontWeight: '600' },
  brandMark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green, borderRadius: 15, marginBottom: 15 },
  eyebrow: { color: '#789171', fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  title: { color: theme.colors.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.7 },
  subtitle: { color: theme.colors.muted, fontSize: 12, marginTop: 6 },
  roleRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  roleCard: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line, borderRadius: 13 },
  roleActive: { borderColor: theme.colors.green, backgroundColor: '#ECF4E9' },
  roleLabel: { color: theme.colors.muted, fontSize: 11, fontWeight: '700' },
  roleLabelActive: { color: theme.colors.green },
  form: { gap: 8, marginTop: 18 },
  label: { color: '#536751', fontSize: 11, fontWeight: '700', marginTop: 3 },
  optional: { color: '#98A298', fontWeight: '400' },
  inputWrap: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.line },
  input: { flex: 1, color: theme.colors.ink, fontSize: 12, paddingVertical: 10 },
  submit: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 9, borderRadius: 12, backgroundColor: theme.colors.green },
  submitText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 19 },
  footerText: { color: theme.colors.muted, fontSize: 11 },
  footerLink: { color: theme.colors.green, fontWeight: '800', fontSize: 11 },
});
