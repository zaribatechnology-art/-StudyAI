import { createContext, useContext, useState, useCallback } from "react";
import { api, getToken, setToken } from "@/lib/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [token, setTokenState] = useState(() => getToken());

  const { data, isLoading } = useQuery({
    queryKey: ["me"],
    queryFn: () => api("/api/auth/me"),
    enabled: Boolean(token),
    retry: false,
    staleTime: 60_000,
  });

  const login = useCallback(
    async (email, password) => {
      const res = await api("/api/auth/login", { method: "POST", body: { email, password } });
      setToken(res.token);
      setTokenState(res.token);
      queryClient.setQueryData(["me"], { user: res.user });
      return res.user;
    },
    [queryClient]
  );

  const register = useCallback(
    async (name, email, password) => {
      const res = await api("/api/auth/register", { method: "POST", body: { name, email, password } });
      setToken(res.token);
      setTokenState(res.token);
      queryClient.setQueryData(["me"], { user: res.user });
      return res.user;
    },
    [queryClient]
  );

  const logout = useCallback(() => {
    setToken(null);
    setTokenState(null);
    queryClient.clear();
  }, [queryClient]);

  const value = {
    user: data?.user || null,
    token,
    isLoading,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}