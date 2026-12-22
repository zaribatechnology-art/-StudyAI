import { useAuth } from "@/context/AuthContext";
import { Navigate, useLocation } from "react-router-dom";

export default function ProtectedRoute({ children }) {
  const { token, isLoading } = useAuth();
  const location = useLocation();

  if (!isLoading && !token) {
    return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
  }
  return children;
}
