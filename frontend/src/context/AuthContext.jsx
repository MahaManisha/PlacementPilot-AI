import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [officer, setOfficer] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setOfficer(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest('/auth/me');
      setOfficer(data.officer);
    } catch {
      setAuthToken(null);
      setOfficer(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    const handleUnauth = () => setOfficer(null);
    window.addEventListener('pp:unauthorized', handleUnauth);
    return () => window.removeEventListener('pp:unauthorized', handleUnauth);
  }, [loadProfile]);

  const login = async (email, password) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setAuthToken(data.token);
    setOfficer(data.officer);
    return data.officer;
  };

  const logout = () => {
    setAuthToken(null);
    setOfficer(null);
  };

  return (
    <AuthContext.Provider value={{ officer, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
