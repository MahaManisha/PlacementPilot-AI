import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Companies from './pages/Companies';
import Analysis from './pages/Analysis';
import Results from './pages/Results';
import History from './pages/History';

function ProtectedRoute({ children }) {
  const { officer, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#060914] flex items-center justify-center text-slate-400 text-sm">
        Initializing PlacementPilot AI...
      </div>
    );
  }
  if (!officer) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="students" element={<Students />} />
            <Route path="companies" element={<Companies />} />
            <Route path="analysis" element={<Analysis />} />
            <Route path="results" element={<Results />} />
            <Route path="history" element={<History />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
