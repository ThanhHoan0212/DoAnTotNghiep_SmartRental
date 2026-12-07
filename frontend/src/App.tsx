import { Route, Routes } from "react-router-dom";

import Header from "./components/Header";
import ChatPage from "./pages/ChatPage";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ProfilePage from "./pages/ProfilePage";
import PostRoomPage from "./pages/PostRoomPage";
import MyRoomsPage from "./pages/MyRoomsPage";
import RoomDetailPage from "./pages/RoomDetailPage";
import RoomsPage from "./pages/RoomsPage";
import FavoritesPage from "./pages/FavoritesPage";
import ContractsPage from "./pages/ContractsPage";
import ContractDetailPage from "./pages/ContractDetailPage";
import InvoicesPage from "./pages/InvoicesPage";
import NotificationsPage from "./pages/NotificationsPage";
import EkycPage from "./pages/EkycPage";

import VnpayReturnPage from "./pages/VnpayReturnPage";
import ChatbotWidget from "./components/ChatbotWidget";
import AdminPage from "./pages/AdminPage";
import SupportResultsPage from "./pages/SupportResultsPage";

function App() {
  return (
    <AuthProvider>
      <Header />

      <Routes>
        <Route path="/my-rooms" element={<ProtectedRoute allowedRoles={['LANDLORD', 'ADMIN']}><MyRoomsPage /></ProtectedRoute>} />
        <Route path="/chat" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
        <Route path="/admin/*" element={<ProtectedRoute allowedRoles={['ADMIN']}><AdminPage /></ProtectedRoute>} />
        <Route path="/support" element={<ProtectedRoute><SupportResultsPage /></ProtectedRoute>} />
        <Route path="/" element={<HomePage />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/rooms/:id" element={<RoomDetailPage />} />
        <Route path="/payment/vnpay-return" element={<ProtectedRoute><VnpayReturnPage /></ProtectedRoute>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ekyc"
          element={
            <ProtectedRoute>
              <EkycPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/favorites"
          element={
            <ProtectedRoute>
              <FavoritesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contracts"
          element={
            <ProtectedRoute>
              <ContractsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contracts/:id"
          element={
            <ProtectedRoute>
              <ContractDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoices"
          element={
            <ProtectedRoute>
              <InvoicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/post-room"
          element={
            <ProtectedRoute allowedRoles={['LANDLORD', 'ADMIN']}>
              <PostRoomPage />
            </ProtectedRoute>
          }
        />
      </Routes>

      <ChatbotWidget />
    </AuthProvider>
  );
}

export default App;
