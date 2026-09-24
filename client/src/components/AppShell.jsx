import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { Home, Upload, History, BarChart3, GraduationCap, Sun, Moon, LogOut, Monitor, Sparkles } from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const NAV = [
  { to: "/", label: "Library", icon: Home },
  { to: "/upload", label: "Upload", icon: Upload },
  { to: "/history", label: "History", icon: History },
  { to: "/progress", label: "Progress", icon: BarChart3 },
];

function fmtResetAt(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

function UsageBadge() {
  const { data } = useQuery({
    queryKey: ["usage"],
    queryFn: () => api("/api/usage"),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const used = data?.used ?? 0;
  const limit = data?.limit ?? 20;
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const low = used >= limit;
  const warn = !low && pct >= 80;

  return (
    <div
      title={`Daily AI calls: ${used} of ${limit}${data?.resetsAt ? ` · resets at ${fmtResetAt(data.resetsAt)}` : ""}`}
      className={cn(
        "hidden items-center gap-2 rounded-full border px-3 py-1.5 sm:flex",
        low && "border-destructive/50 bg-destructive/10 text-destructive",
        warn && !low && "border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
      )}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" />
      <div className="flex min-w-[64px] flex-col gap-1">
        <span className="text-[11px] font-medium leading-none">
          {used}/{limit} AI calls
        </span>
        <Progress value={pct} className="h-1" />
      </div>
    </div>
  );
}

export default function AppShell({ children }) {
  const location = useLocation();
  const { user, isLoading, logout } = useAuth();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const navigate = useNavigate();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <Skeleton className="h-12 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 glass">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2 text-lg font-bold tracking-tight"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="hidden sm:inline">StudyAI</span>
          </button>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Button
                  key={item.to}
                  variant={active ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => navigate(item.to)}
                  className="gap-2"
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {user && <UsageBadge />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Theme">
                  {resolvedTheme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Appearance</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setTheme("light")}>
                  <Sun className="h-4 w-4" /> Light
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("dark")}>
                  <Moon className="h-4 w-4" /> Dark
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("system")}>
                  <Monitor className="h-4 w-4" /> System
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {user.name?.[0]?.toUpperCase() || "U"}
                    </span>
                    <span className="hidden max-w-[120px] truncate text-sm sm:inline">{user.name}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>
                    <div className="text-xs text-muted-foreground">{user.email}</div>
                    {user.name}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => { logout(); navigate("/auth"); }}>
                    <LogOut className="h-4 w-4" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 md:pb-12">
        {children}
        <Outlet />
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/90 glass md:hidden">
        <div className="grid grid-cols-4">
          {NAV.map((item) => {
            const active = location.pathname === item.to;
            return (
              <motion.button
                key={item.to}
                whileTap={{ scale: 0.92 }}
                onClick={() => navigate(item.to)}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium text-muted-foreground transition-colors",
                  active && "text-primary"
                )}
              >
                <item.icon className={cn("h-5 w-5", active && "fill-primary/10")} />
                {item.label}
              </motion.button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}