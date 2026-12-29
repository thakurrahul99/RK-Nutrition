/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect } from 'react';
import { apiRequest, setAuthToken, getAuthToken } from '../services/api';

const AuthContext = createContext(null);

const isPrivilegedRole = (role) => role === 'CLIENT_ADMIN' || role === 'SUPER_ADMIN';

const readInitialUser = () => {
  try {
    const sessionSaved = sessionStorage.getItem('rk_auth_user');
    if (sessionSaved) {
      return JSON.parse(sessionSaved);
    }
    const localSaved = localStorage.getItem('rk_auth_user');
    if (localSaved) {
      const parsed = JSON.parse(localSaved);
      // Never auto-restore Admin/Super Admin sessions from persistent localStorage
      if (isPrivilegedRole(parsed?.role)) {
        localStorage.removeItem('rk_auth_user');
        localStorage.removeItem('rk_auth_token');
        return null;
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
};

const persistUserSession = (userObj, authToken) => {
  try {
    const privileged = isPrivilegedRole(userObj?.role);
    if (privileged) {
      sessionStorage.setItem('rk_auth_user', JSON.stringify(userObj));
      localStorage.removeItem('rk_auth_user');
      if (authToken) setAuthToken(authToken, true);
    } else {
      localStorage.setItem('rk_auth_user', JSON.stringify(userObj));
      sessionStorage.removeItem('rk_auth_user');
      if (authToken) setAuthToken(authToken, false);
    }
  } catch {
    // Ignore storage errors
  }
};

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAuthToken());
  const [user, setUser] = useState(() => readInitialUser());
  const [isLoading, setIsLoading] = useState(true);

  const [recentActivity, setRecentActivity] = useState(() => {
    try {
      const saved = localStorage.getItem('rk_admin_activity');
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) ? parsed : [
        { id: '1', action: 'Dual-Admin session engine initialized', time: new Date().toLocaleTimeString(), type: 'auth' }
      ];
    } catch {
      return [
        { id: '1', action: 'Dual-Admin session engine initialized', time: new Date().toLocaleTimeString(), type: 'auth' }
      ];
    }
  });

  const logActivity = (action, type = 'info') => {
    try {
      const entry = {
        id: Date.now().toString(),
        action,
        type,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setRecentActivity((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const updated = [entry, ...list.slice(0, 14)];
        try {
          localStorage.setItem('rk_admin_activity', JSON.stringify(updated));
        } catch {
          // Ignore localStorage errors
        }
        return updated;
      });
    } catch {
      // Ignore logging errors
    }
  };

  // Verify token on mount with server
  useEffect(() => {
    const verifySession = async () => {
      const existingToken = getAuthToken();
      if (!existingToken) {
        setIsLoading(false);
        return;
      }

      const hasSessionToken = Boolean(sessionStorage.getItem('rk_auth_token'));
      const res = await apiRequest('/auth/me', { timeoutMs: 45000 });
      if (res.success && res.user) {
        // Require explicit active tab/session token for Admin & Super Admin consoles
        if (isPrivilegedRole(res.user.role) && !hasSessionToken) {
          setAuthToken(null);
          setToken(null);
          setUser(null);
          localStorage.removeItem('rk_auth_user');
          sessionStorage.removeItem('rk_auth_user');
        } else {
          setUser(res.user);
          persistUserSession(res.user, existingToken);
        }
      } else if (res.status === 401 || res.status === 403 || res.status === 404) {
        // Only clear credentials when the server explicitly rejects/invalidates the token
        setAuthToken(null);
        setToken(null);
        setUser(null);
        localStorage.removeItem('rk_auth_user');
        sessionStorage.removeItem('rk_auth_user');
      }
      setIsLoading(false);
    };

    verifySession();

    const handleAuthInvalid = () => {
      setAuthToken(null);
      setToken(null);
      setUser(null);
      try {
        localStorage.removeItem('rk_auth_user');
        localStorage.removeItem('rk_auth_token');
        sessionStorage.removeItem('rk_auth_user');
        sessionStorage.removeItem('rk_auth_token');
      } catch {
        // Ignore storage errors
      }
    };

    window.addEventListener('rk:auth-invalid', handleAuthInvalid);
    return () => window.removeEventListener('rk:auth-invalid', handleAuthInvalid);
  }, []);

  const login = async (email, password, requestedPortal = null) => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      timeoutMs: 50000,
      body: JSON.stringify({ email, password, requestedPortal })
    });

    if (res.success && res.token && res.user) {
      persistUserSession(res.user, res.token);
      setToken(res.token);
      setUser(res.user);
      logActivity(`Signed in to ${res.user.role} console as ${res.user.email}`, 'auth');
      return { success: true, user: res.user };
    }

    return {
      success: false,
      error: res.error || 'Authentication failed. Please verify credentials.'
    };
  };

  const register = async (name, email, password, phone) => {
    const res = await apiRequest('/auth/register', {
      method: 'POST',
      timeoutMs: 50000,
      body: JSON.stringify({ name, email, password, phone })
    });

    if (res.success && res.token && res.user) {
      persistUserSession(res.user, res.token);
      setToken(res.token);
      setUser(res.user);
      logActivity(`New customer account registered: ${res.user.email}`, 'auth');
      return { success: true, user: res.user };
    }

    return {
      success: false,
      error: res.error || 'Registration failed. Please check your information.'
    };
  };

  const logout = async (options = {}) => {
    const activeToken = token || getAuthToken();
    const allSessions = Boolean(options?.allSessions);

    // Clear local credentials immediately so sensitive tokens are never left accessible in storage
    setAuthToken(null);
    setToken(null);
    setUser(null);
    try {
      localStorage.removeItem('rk_auth_user');
      localStorage.removeItem('rk_auth_token');
      sessionStorage.removeItem('rk_auth_user');
      sessionStorage.removeItem('rk_auth_token');
    } catch {
      // Ignore storage errors
    }

    if (!activeToken) {
      logActivity('Local session cleared (no active server token)', 'auth');
      return { success: true, localSignedOut: true, serverRevoked: false };
    }

    try {
      const res = await apiRequest('/auth/logout', {
        method: 'POST',
        timeoutMs: 8000,
        headers: { Authorization: `Bearer ${activeToken}` },
        body: JSON.stringify({ allSessions })
      });

      if (res?.success && res.serverRevoked === true) {
        logActivity(
          allSessions
            ? 'Signed out from all devices (server confirmed)'
            : 'User signed out of current session (server confirmed)',
          'auth'
        );
        return {
          success: true,
          localSignedOut: true,
          serverRevoked: true,
          scope: res.scope || (allSessions ? 'all_sessions' : 'current_device')
        };
      }

      const errMsg = res?.error || 'Signed out locally, but server-side session revocation could not be confirmed.';
      logActivity('Signed out locally (server revocation unconfirmed)', 'warn');
      return {
        success: false,
        localSignedOut: true,
        serverRevoked: false,
        status: res?.status || 0,
        error: errMsg
      };
    } catch (err) {
      logActivity('Signed out locally (server unreachable during revocation)', 'warn');
      return {
        success: false,
        localSignedOut: true,
        serverRevoked: false,
        status: 0,
        error: err?.message || 'Signed out locally, but the server could not be reached to revoke your session.'
      };
    }
  };

  const updateProfile = async (updates) => {
    const res = await apiRequest('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(updates)
    });

    if (res.success && res.user) {
      const nextToken = res.token || token;
      setUser(res.user);
      if (res.token) setToken(res.token);
      persistUserSession(res.user, nextToken);
      logActivity('User profile details updated', 'settings');
      return { success: true, user: res.user };
    }

    return { success: false, error: res.error || 'Failed to update profile.' };
  };

  const changePassword = async (currentPassword, newPassword) => {
    const res = await apiRequest('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword })
    });

    if (res.success) {
      if (res.token && user) {
        persistUserSession(user, res.token);
        setToken(res.token);
      }
      logActivity('Password successfully updated', 'security');
      return { success: true };
    }

    return { success: false, error: res.error || 'Failed to update password.' };
  };

  const refreshUser = async () => {
    const res = await apiRequest('/auth/me');
    if (res.success && res.user) {
      setUser(res.user);
      persistUserSession(res.user, token);
      return { success: true, user: res.user };
    }
    return { success: false };
  };

  const addAddress = async (addressData) => {
    const res = await apiRequest('/auth/addresses', {
      method: 'POST',
      body: JSON.stringify(addressData)
    });
    if (res.success) {
      await refreshUser();
      return { success: true, addresses: res.addresses, address: res.address };
    }
    return { success: false, error: res.error || 'Failed to add address.' };
  };

  const updateAddress = async (id, addressData) => {
    const res = await apiRequest(`/auth/addresses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(addressData)
    });
    if (res.success) {
      await refreshUser();
      return { success: true, addresses: res.addresses, address: res.address };
    }
    return { success: false, error: res.error || 'Failed to update address.' };
  };

  const deleteAddress = async (id) => {
    const res = await apiRequest(`/auth/addresses/${id}`, {
      method: 'DELETE'
    });
    if (res.success) {
      await refreshUser();
      return { success: true, addresses: res.addresses };
    }
    return { success: false, error: res.error || 'Failed to delete address.' };
  };

  const isAuthenticated = Boolean(user && token);
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isClientAdmin = user?.role === 'CLIENT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const isCustomer = user?.role === 'CUSTOMER';

  return (
    <AuthContext.Provider
      value={{
        user,
        adminUser: user, // backwards compatibility
        token,
        isAuthenticated,
        isCustomer,
        isClientAdmin,
        isSuperAdmin,
        isLoading,
        login,
        register,
        logout,
        updateProfile,
        changePassword,
        refreshUser,
        addAddress,
        updateAddress,
        deleteAddress,
        recentActivity,
        logActivity
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      user: null,
      adminUser: null,
      token: null,
      isAuthenticated: false,
      isCustomer: false,
      isClientAdmin: false,
      isSuperAdmin: false,
      isLoading: false,
      login: async () => ({ success: false }),
      register: async () => ({ success: false }),
      logout: () => {},
      updateProfile: async () => ({ success: false }),
      changePassword: async () => ({ success: false }),
      refreshUser: async () => ({ success: false }),
      addAddress: async () => ({ success: false }),
      updateAddress: async () => ({ success: false }),
      deleteAddress: async () => ({ success: false }),
      recentActivity: [],
      logActivity: () => {}
    };
  }
  return context;
}
