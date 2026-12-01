import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, LoginCredentials, RegisterPayload } from '../types';
import { authApi, setStoredToken, getStoredToken, clearStoredAuth } from '../services/api';
import { useToast } from './ToastContext';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<{ success: boolean }>;
  register: (payload: RegisterPayload) => Promise<{ success: boolean }>;
  logout: () => Promise<void>;
  updateUser: (updated: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(getStoredToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { success, error } = useToast();

  const loadCurrentUser = useCallback(async () => {
    const existingToken = getStoredToken();
    if (!existingToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      const res = await authApi.getMe();
      const currentUser = res.user || res.data?.user;
      if (res.success && currentUser) {
        setUser(currentUser);
        setToken(existingToken);
      } else {
        clearStoredAuth();
        setUser(null);
        setToken(null);
      }
    } catch {
      clearStoredAuth();
      setUser(null);
      setToken(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCurrentUser();
  }, [loadCurrentUser]);

  // Listen for unauthorized events to safely reset auth state
  useEffect(() => {
    const handleUnauthorized = () => {
      clearStoredAuth();
      setUser(null);
      setToken(null);
    };

    window.addEventListener('unimart:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('unimart:unauthorized', handleUnauthorized);
  }, []);

  const login = async (credentials: LoginCredentials): Promise<{ success: boolean }> => {
    try {
      setIsLoading(true);
      const res = await authApi.login(credentials);
      if (res.success && res.user && res.token) {
        setUser(res.user);
        setToken(res.token);
        setStoredToken(res.token, res.user.id, credentials.rememberMe ?? true);
        success('Welcome Back!', `Logged in as ${res.user.name} (${res.user.role.toUpperCase()})`);
        return { success: true };
      }
      return { success: false };
    } catch (err: any) {
      error('Login Failed', err.message || 'Invalid email or password.');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (payload: RegisterPayload): Promise<{ success: boolean }> => {
    try {
      setIsLoading(true);
      const res = await authApi.register(payload);
      if (res.success && res.user) {
        success('Account Created!', 'Your account is ready. Please log in with your email and password.');
        return { success: true };
      }
      return { success: false };
    } catch (err: any) {
      error('Registration Failed', err.message || 'Could not complete registration.');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore API network errors during logout
    } finally {
      clearStoredAuth();
      setUser(null);
      setToken(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('unimart:logout'));
      }
      success('Logged Out', 'You have been safely signed out.');
    }
  };

  const updateUser = (updated: User) => {
    setUser(updated);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
