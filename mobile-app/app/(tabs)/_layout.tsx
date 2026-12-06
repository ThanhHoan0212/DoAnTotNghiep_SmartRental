import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

const GREEN = '#216C4D';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: GREEN,
        tabBarInactiveTintColor: '#8A978A',
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginTop: 2 },
        tabBarStyle: {
          height: 65,
          paddingTop: 7,
          paddingBottom: 7,
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E5EAE1',
          elevation: 12,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Trang chủ', tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={typeof color === 'string' ? color : GREEN} size={size} /> }} />
      <Tabs.Screen name="search" options={{ title: 'Tìm phòng', tabBarIcon: ({ color, size }) => <Ionicons name="search-outline" color={typeof color === 'string' ? color : GREEN} size={size} /> }} />
      <Tabs.Screen name="favorites" options={{ title: 'Yêu thích', tabBarIcon: ({ color, size }) => <Ionicons name="heart-outline" color={typeof color === 'string' ? color : GREEN} size={size} /> }} />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Tin nhắn',
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubble-ellipses-outline" color={typeof color === 'string' ? color : GREEN} size={size} />,
        }}
      />
      <Tabs.Screen name="account" options={{ title: 'Tài khoản', tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" color={typeof color === 'string' ? color : GREEN} size={size} /> }} />
    </Tabs>
  );
}
