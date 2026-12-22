import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { GraduationCap, Sun, Moon } from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useTheme } from "@/context/ThemeContext";

export default function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, register } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const from = location.state?.from || "/";

  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [registerForm, setRegisterForm] = useState({ name: "", email: "", password: "" });

  const submit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        await login(loginForm.email, loginForm.password);
        toast.success("Welcome back!");
      } else {
        await register(registerForm.name, registerForm.email, registerForm.password);
        toast.success("Account created!");
      }
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4 pb-8 pt-16">
      <button
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        className="absolute right-4 top-4 grid size-11 place-items-center rounded-full border bg-card"
        aria-label="Toggle theme"
      >
        {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-md"
      >
        <div className="mb-6 flex items-center justify-center gap-3">
          <GraduationCap className="size-10 rounded-xl bg-primary p-2 text-primary-foreground" />
          <h1 className="text-2xl font-bold tracking-tight">StudyAI</h1>
        </div>

        <Card>
          <Tabs
            value={mode}
            onValueChange={(value) => {
              setMode(value);
              setError("");
            }}
          >
            <CardHeader>
              <TabsList className="grid h-auto w-full grid-cols-2">
                <TabsTrigger disabled={loading} className="h-11 px-1" value="login">
                  Sign in
                </TabsTrigger>
                <TabsTrigger disabled={loading} className="h-11 px-1" value="register">
                  Create account
                </TabsTrigger>
              </TabsList>
              <CardTitle className="pt-4 text-xl">
                {mode === "login" ? "Welcome back" : "Create your study library"}
              </CardTitle>
              <CardDescription>
                {mode === "login"
                  ? "Sign in to pick up where you left off."
                  : "Turn your books and notes into practice quizzes."}
              </CardDescription>
            </CardHeader>

            <CardContent>
              {error && (
                <p role="alert" className="mb-4 text-sm font-medium text-destructive">
                  {error}
                </p>
              )}
              <TabsContent value="login">
                <form onSubmit={submit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email">Email</Label>
                    <Input
                      id="login-email"
                      autoComplete="username"
                      type="email"
                      required
                      placeholder="you@school.edu"
                      value={loginForm.email}
                      onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-password">Password</Label>
                    <Input
                      id="login-password"
                      autoComplete="current-password"
                      type="password"
                      required
                      placeholder="••••••••"
                      value={loginForm.password}
                      onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? "Signing in..." : "Sign in"}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="register">
                <form onSubmit={submit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-name">Name</Label>
                    <Input
                      id="reg-name"
                      autoComplete="name"
                      maxLength={80}
                      required
                      placeholder="Alex Student"
                      value={registerForm.name}
                      onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-email">Email</Label>
                    <Input
                      id="reg-email"
                      autoComplete="email"
                      type="email"
                      required
                      placeholder="you@school.edu"
                      value={registerForm.email}
                      onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-password">Password</Label>
                    <Input
                      id="reg-password"
                      autoComplete="new-password"
                      minLength={6}
                      maxLength={72}
                      type="password"
                      required
                      placeholder="At least 6 characters"
                      value={registerForm.password}
                      onChange={(e) =>
                        setRegisterForm({ ...registerForm, password: e.target.value })
                      }
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? "Creating..." : "Create account"}
                  </Button>
                </form>
              </TabsContent>
            </CardContent>
          </Tabs>
        </Card>
      </motion.div>
    </div>
  );
}
