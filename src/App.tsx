import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { PatientHome } from './components/patient/PatientHome';
import { BookingWorkspace } from './components/patient/BookingWorkspace';
import { PatientReviewPage } from './components/patient/PatientReviewPage';
import { PracticeWorkspace } from './components/admin/PracticeWorkspace';
import { AdminPortalPage } from './components/admin/AdminPortalPage';
import { CommandPalette } from './components/admin/CommandPalette';
import { ToastContainer } from './components/common/Toast';
import { PageMetadata } from './components/common/PageMetadata';

const AppContent: React.FC = () => {
  const { activeView } = useApp();

  return (
    <>
      <PageMetadata view={activeView} />
      {/* Dynamic View Router */}
      {activeView === 'patient-home' && <PatientHome />}
      {activeView === 'patient-booking' && <BookingWorkspace />}
      {activeView === 'patient-review' && <PatientReviewPage />}
      {activeView === 'admin-login' && <AdminPortalPage />}
      {activeView === 'admin' && <PracticeWorkspace />}

      {/* Global Command Palette (⌘K) */}


      {/* Global Toast Notifications */}
      <ToastContainer />
    </>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
