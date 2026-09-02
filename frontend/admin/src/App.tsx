import { Navigate, Route, Routes } from 'react-router-dom';

import AdminLayout from './layout/AdminLayout';
import SignupRequests from './pages/SignupRequests';
import Accounts from './pages/Accounts';

/**
 * 최종(운영) 관리자 콘솔.
 * 사용자용 안전관리 콘솔은 frontend/web에 따로 있다 — 두 앱은 완전히 독립이다.
 */
export default function App() {
  return (
    <AdminLayout>
      <Routes>
        {/* 운영자가 로그인해서 가장 먼저 볼 것은 "처리할 가입 신청" */}
        <Route path="/" element={<Navigate to="/signup-requests" replace />} />
        <Route path="/signup-requests" element={<SignupRequests />} />
        <Route path="/accounts" element={<Accounts />} />
        <Route path="*" element={<Navigate to="/signup-requests" replace />} />
      </Routes>
    </AdminLayout>
  );
}
