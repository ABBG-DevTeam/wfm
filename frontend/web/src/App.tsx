import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

import ConsoleLayout from './console/ConsoleLayout';
import { ScopeProvider } from './console/scope';
import { AuthProvider, useAuth } from './console/auth';
import LoginPage from './pages/LoginPage';
import DashboardHome from './pages/DashboardHome';

import AboveDashboard from './pages/dashboard/AboveDashboard';
import UnderDashboard from './pages/dashboard/UnderDashboard';
import EngineerDashboard from './pages/dashboard/EngineerDashboard';

import {
  AboveList, AttendanceList, DiagnosticRoute, EngineerList, EngineerNoticeList,
  EvaluationList, FieldList, ManagerHistoryList, ManagerList, ReferenceList,
  UnderList, UnderNoticeList, VocList,
} from './pages/lists';

import FieldForm from './pages/field/FieldForm';
import { AboveForm, UnderForm } from './pages/contractor/ContractorForm';
import EngineerForm from './pages/engineer/EngineerForm';
import EvaluationDetail from './pages/evaluation/EvaluationDetail';
import EvaluationForm from './pages/evaluation/EvaluationForm';
import AttendanceForm from './pages/attendance/AttendanceForm';
import DiagnosticInsert from './pages/diagnostic/DiagnosticInsert';
import DiagnosticView from './pages/diagnostic/DiagnosticView';
import {
  EngineerNoticeForm, ManagerForm, ReferenceForm, UnderNoticeForm, VocView,
} from './pages/content/forms';
import {
  AboveDetail, EngineerDetail, EngineerNoticeDetail, FieldDetail,
  ReferenceDetail, UnderDetail, UnderNoticeDetail,
} from './pages/details';
import { MachineDetail, MachineForm, MachineList } from './pages/machine/machine';
import CommitteeForm from './pages/committee/CommitteeForm';

/**
 * 로그인 안 됐으면 로그인 화면으로 보낸다.
 * `from`에 원래 가려던 경로를 담아, 로그인 후 그리로 돌아가게 한다
 * (지금은 대시보드로 통일하지만 딥링크 대비로 남긴다).
 */
function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, restoring } = useAuth();
  const loc = useLocation();
  // 쿠키로 세션을 되살리는 중이면 판단을 미룬다 — 여기서 튕기면 새로고침할 때마다
  // 로그인 화면이 한 번 번쩍이고 원래 경로도 잃는다.
  if (restoring) return null;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  }
  return <>{children}</>;
}

/**
 * 사용자 안전관리 콘솔 라우팅.
 * 경로는 가디언과 맞췄다 — `/field` `/above` `/under` `/engineer` `/diagnostic` …
 * 등록은 `/insert`, 수정은 `/update/{id}`, 상세는 `/view/{id}` 규칙을 따른다.
 *
 * **로그인(`/login`)만 공개**다. 나머지는 전부 RequireAuth 뒤 + 콘솔 셸 안에 있다.
 */
export default function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* 공개 — 콘솔 셸 없이 전체 화면 */}
        <Route path="/login" element={<LoginPage />} />

        {/* 보호 — 인증 + 콘솔 셸 */}
        <Route
          path="*"
          element={
            <RequireAuth>
              <ScopeProvider>
                <ConsoleLayout>
                  <ConsoleRoutes />
                </ConsoleLayout>
              </ScopeProvider>
            </RequireAuth>
          }
        />
      </Routes>
    </AuthProvider>
  );
}

/** 콘솔 내부 라우트 — RequireAuth 뒤에서만 렌더된다. */
function ConsoleRoutes() {
  return (
    <Routes>
      <Route path="/" element={<DashboardHome />} />

          {/* 역할별 대시보드 3종 */}
          <Route path="/dashboard/above" element={<AboveDashboard />} />
          <Route path="/dashboard/under" element={<UnderDashboard />} />
          <Route path="/dashboard/engineer" element={<EngineerDashboard />} />

          {/* 현장 — 진단표 배정·직무별 서류 정의가 여기서 이뤄진다 */}
          <Route path="/field" element={<FieldList />} />
          <Route path="/field/insert" element={<FieldForm />} />
          <Route path="/field/view/:id" element={<FieldDetail />} />
          <Route path="/field/update/:id" element={<FieldForm />} />

          {/* 업체 */}
          <Route path="/above" element={<AboveList />} />
          <Route path="/above/insert" element={<AboveForm />} />
          <Route path="/above/view/:id" element={<AboveDetail />} />
          <Route path="/above/update/:id" element={<AboveForm />} />
          <Route path="/under" element={<UnderList />} />
          <Route path="/under/insert" element={<UnderForm />} />
          <Route path="/under/view/:id" element={<UnderDetail />} />
          <Route path="/under/update/:id" element={<UnderForm />} />

          {/* 기술인 */}
          <Route path="/engineer" element={<EngineerList />} />
          <Route path="/engineer/view/:id" element={<EngineerDetail />} />
          <Route path="/engineer/update/:id" element={<EngineerForm />} />

          <Route path="/attendance" element={<AttendanceList />} />
          <Route path="/attendance/insert" element={<AttendanceForm />} />
          <Route path="/attendance/update/:id" element={<AttendanceForm />} />
          {/* 건설기계 — 원본 미확보(하수급사 권한). 대시보드에서 역설계한 추정 구현 */}
          <Route path="/machine" element={<MachineList />} />
          <Route path="/machine/insert" element={<MachineForm />} />
          <Route path="/machine/view/:id" element={<MachineDetail />} />
          <Route path="/machine/update/:id" element={<MachineForm />} />

          {/* 진단 — 연쇄 조회 등록 · 반려 처리 상세 */}
          <Route path="/diagnostic" element={<DiagnosticRoute />} />
          <Route path="/diagnostic/insert" element={<DiagnosticInsert />} />
          <Route path="/diagnostic/view/:id" element={<DiagnosticView />} />
          <Route path="/diagnostic/update/:id" element={<DiagnosticInsert />} />

          {/* 평가표 = 진단 항목 마스터 */}
          <Route path="/evaluation" element={<EvaluationList />} />
          <Route path="/evaluation/insert" element={<EvaluationForm />} />
          <Route path="/evaluation/update/:id" element={<EvaluationForm />} />
          <Route path="/evaluation/:id" element={<EvaluationDetail />} />

          {/* 콘텐츠 */}
          <Route path="/notice/under" element={<UnderNoticeList />} />
          <Route path="/notice/under/insert" element={<UnderNoticeForm />} />
          <Route path="/notice/under/view/:id" element={<UnderNoticeDetail />} />
          <Route path="/notice/under/update/:id" element={<UnderNoticeForm />} />
          <Route path="/notice/engineer" element={<EngineerNoticeList />} />
          <Route path="/notice/engineer/insert" element={<EngineerNoticeForm />} />
          <Route path="/notice/engineer/view/:id" element={<EngineerNoticeDetail />} />
          <Route path="/notice/engineer/update/:id" element={<EngineerNoticeForm />} />
          <Route path="/notice/engineer/update/:id" element={<EngineerNoticeForm />} />
          <Route path="/reference" element={<ReferenceList />} />
          <Route path="/reference/insert" element={<ReferenceForm />} />
          <Route path="/reference/view/:id" element={<ReferenceDetail />} />
          <Route path="/reference/update/:id" element={<ReferenceForm />} />
          <Route path="/voc" element={<VocList />} />
          <Route path="/voc/:id" element={<VocView />} />
          <Route path="/voc/update/:id" element={<VocView />} />

          {/* 시스템 운영 */}
          <Route path="/manager" element={<ManagerList />} />
          <Route path="/manager/insert" element={<ManagerForm />} />
          <Route path="/manager/update/:id" element={<ManagerForm />} />
          <Route path="/manager/history" element={<ManagerHistoryList />} />

          {/* 산업안전보건위원회 분기 실적 편집 */}
          <Route path="/committee/update" element={<CommitteeForm />} />

      <Route path="*" element={<DashboardHome />} />
    </Routes>
  );
}
