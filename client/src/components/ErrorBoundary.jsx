import { Component } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TriangleAlert, RotateCcw, Home } from "lucide-react";

/**
 * Last line of defence: keeps a render-time crash from white-screening the
 * whole app — students get a recovery path instead of a blank page.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("StudyAI crashed:", error, info);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md">
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <TriangleAlert className="h-5 w-5" />
            </div>
            <CardTitle className="text-lg">Something went wrong</CardTitle>
            <CardDescription>
              StudyAI hit an unexpected error. Your books and results are safe — reloading usually
              fixes it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="rounded-lg bg-muted/60 p-3 font-mono text-xs text-muted-foreground">
              {String(error?.message || error)}
            </p>
            <div className="flex gap-2">
              <Button className="flex-1 gap-2" onClick={() => window.location.reload()}>
                <RotateCcw className="h-4 w-4" /> Reload
              </Button>
              <Button
                variant="outline"
                className="flex-1 gap-2"
                onClick={() => window.location.assign("/")}
              >
                <Home className="h-4 w-4" /> Home
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }
}
