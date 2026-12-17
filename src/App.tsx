/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AcademyProvider, useAcademy } from './context/AcademyContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { EnrollmentDrawer } from './components/EnrollmentDrawer';
import { AgoraClassroomModal } from './components/AgoraClassroomModal';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { CoursesPage, CourseDetailPage } from './pages/CoursesPage';
import { StudentAuthPage } from './pages/StudentAuthPage';
import { TeacherAuthPage } from './pages/TeacherAuthPage';
import { StudentDashboard } from './pages/StudentDashboard';
import { TeacherDashboard } from './pages/TeacherDashboard';
import { AdminDashboard } from './pages/AdminDashboard';
import { QuranReaderPage } from './pages/QuranReaderPage';
import { ContactPage } from './pages/ContactPage';

const AppShell: React.FC = () => {
  const { route, activeClassroomLesson } = useAcademy();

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
      case 'student-auth':
        return <StudentAuthPage />;
      case 'teacher-auth':
        return <TeacherAuthPage />;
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
