import { Navigate, Route, Routes } from 'react-router-dom'
import { NetworkStatus } from './components/NetworkStatus'
import { ToastProvider } from './components/Toast'
import { PatientLayout } from './layouts/PatientLayout'
import { StaffLayout } from './layouts/StaffLayout'
import { Entry } from './pages/Entry'
import { PatientHistory } from './pages/patient/History'
import { PatientHome } from './pages/patient/Home'
import { PatientLanding } from './pages/patient/Landing'
import { PatientDocuments, PatientPrescriptions, PatientReports } from './pages/patient/Lists'
import { PatientPrivacy } from './pages/patient/Privacy'
import { PatientRecordPage } from './pages/patient/RecordPage'
import { SharedRecord } from './pages/Shared'
import { Dashboard } from './pages/staff/Dashboard'
import { EditPatient } from './pages/staff/EditPatient'
import { NewPatient } from './pages/staff/NewPatient'
import { PatientWorkspace } from './pages/staff/PatientWorkspace'
import { Patients } from './pages/staff/Patients'
import { Profile } from './pages/staff/Profile'
import { StaffRecordPage } from './pages/staff/RecordPage'
import { Records } from './pages/staff/Records'
import { ScrollToTop } from './components/ScrollToTop'
import { PrivacyNotice } from './components/PrivacyNotice'
import { Privacy, Terms } from './pages/Legal'
import { Admin } from './pages/staff/Admin'
import { StaffLogin } from './pages/staff/Login'
import { StaffRegister } from './pages/staff/Register'
import { RequirePatient, RequireStaff } from './services/auth'

export default function App() {
  return (
    <ToastProvider>
      <NetworkStatus />
      <ScrollToTop />
      <PrivacyNotice />
      <Routes>
        <Route path="/" element={<Entry />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/staff/login" element={<StaffLogin />} />
        <Route path="/staff/register" element={<StaffRegister />} />
        <Route path="/share" element={<SharedRecord />} />

        <Route path="/staff" element={<RequireStaff><StaffLayout /></RequireStaff>}>
          <Route index element={<Dashboard />} />
          <Route path="patients" element={<Patients />} />
          <Route path="patients/new" element={<NewPatient />} />
          <Route path="patients/:pid" element={<PatientWorkspace />} />
          <Route path="patients/:pid/edit" element={<EditPatient />} />
          <Route path="patients/:pid/records/:rid" element={<StaffRecordPage />} />
          <Route path="records" element={<RequireStaff permission="record:read"><Records /></RequireStaff>} />
          <Route path="admin" element={<RequireStaff permission="user:manage"><Admin /></RequireStaff>} />
          <Route path="profile" element={<Profile />} />
        </Route>

        <Route path="/patient" element={<PatientLanding />} />
        <Route path="/patient/:pid" element={<RequirePatient><PatientLayout /></RequirePatient>}>
          <Route index element={<PatientHome />} />
          <Route path="history" element={<PatientHistory />} />
          <Route path="reports" element={<PatientReports />} />
          <Route path="prescriptions" element={<PatientPrescriptions />} />
          <Route path="documents" element={<PatientDocuments />} />
          <Route path="records/:rid" element={<PatientRecordPage />} />
          <Route path="privacy" element={<PatientPrivacy />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ToastProvider>
  )
}
