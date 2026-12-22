import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, getToken, setToken, setUnauthorizedHandler } from "@/lib/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [token, setTokenState] = useState(() => getToken());

  // Any 401 from a protected endpoint (expired/revoked JWT) signs the user out
  // cleanly instead of leaving the app in a half-loaded, broken state.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setTokenState(null);
      queryClient.clear();
      toast.warning("Your session expired. Please sign in again.");
      navigate("/auth", { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient, navigate]);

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
    [queryClient],
  );

  const register = useCallback(
    async (name, email, password) => {
      const res = await api("/api/auth/register", {
        method: "POST",
        body: { name, email, password },
      });
      setToken(res.token);
      setTokenState(res.token);
      queryClient.setQueryData(["me"], { user: res.user });
      return res.user;
    },
    [queryClient],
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
