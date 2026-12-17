/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { AcademyProvider, useAcademy } from './context/AcademyContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { EnrollmentDrawer } from './components/EnrollmentDrawer';
import { AgoraClassroomModal } from './components/AgoraClassroomModal';
import { AdminAccountManagerModal } from './components/AdminAccountManagerModal';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { CoursesPage, CourseDetailPage } from './pages/CoursesPage';
import { AuthPage } from './pages/AuthPage';
import { StudentDashboard } from './pages/StudentDashboard';
import { TeacherDashboard } from './pages/TeacherDashboard';
import { AdminDashboard } from './pages/AdminDashboard';
import { QuranReaderPage } from './pages/QuranReaderPage';
import { ContactPage } from './pages/ContactPage';
import { SecretAdminSetupPage } from './pages/SecretAdminSetupPage';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
    return true;
  }
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

const AppShell: React.FC = () => {
  const {
    route,
    activeClassroomLesson,
    auth,
    firebaseUser,
    adminAccountModalOpen,
    openAdminAccountModal,
    closeAdminAccountModal,
  } = useAcademy();

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'F8' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
        return;
      }

      // Never trigger F8 while typing inside any input, textarea, select, or contentEditable element
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
        return;
      }

      // Strictly do nothing if visitor, student, teacher, unverified, suspended, or pending password change
      const hasAccountMgmtAccess = Boolean(
        auth?.role === 'super_admin' ||
          (auth?.role === 'admin' &&
            (auth.permissions.includes('manage_accounts') ||
              auth.permissions.includes('manage_teachers')))
      );
      const isAuthorizedStaff = Boolean(
        firebaseUser?.emailVerified &&
          hasAccountMgmtAccess &&
          auth?.active !== false &&
          auth?.accountStatus === 'approved' &&
          auth?.mustChangePassword !== true
      );
      if (!isAuthorizedStaff) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      if (adminAccountModalOpen) {
        closeAdminAccountModal();
      } else {
        openAdminAccountModal();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    adminAccountModalOpen,
    auth?.accountStatus,
    auth?.active,
    auth?.mustChangePassword,
    auth?.permissions,
    auth?.role,
    closeAdminAccountModal,
    firebaseUser?.emailVerified,
    openAdminAccountModal,
  ]);

  const renderPage = () => {
    switch (route) {
      case 'home':
        return <HomePage />;
      case 'about':
        return <AboutPage />;
      case 'courses':
        return <CoursesPage />;
      case 'course-detail':
        return <CourseDetailPage />;
      case 'auth':
        return <HomePage />;
      case 'register':
        return <AuthPage />;
      case 'student-dashboard':
        return <StudentDashboard />;
      case 'teacher-dashboard':
        return <TeacherDashboard />;
      case 'admin-dashboard':
        return <AdminDashboard />;
      case 'quran':
        return <QuranReaderPage />;
      case 'contact':
        return <ContactPage />;
      case 'secret-admin-setup':
        return <SecretAdminSetupPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#FAF7F0] text-[#18201C]">
      <Navbar />
      <main className="flex-1">{renderPage()}</main>
      <Footer />
      <WhatsAppFloat />
      <EnrollmentDrawer />
      <AdminAccountManagerModal />
      {activeClassroomLesson && <AgoraClassroomModal />}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AcademyProvider>
        <AppShell />
      </AcademyProvider>
    </ErrorBoundary>
  );
}
