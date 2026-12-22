import { Routes, Route, Navigate } from "react-router-dom";
import { MotionConfig } from "framer-motion";

import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";

import AuthPage from "@/pages/AuthPage";
import LibraryPage from "@/pages/LibraryPage";
import UploadPage from "@/pages/UploadPage";
import BookDetailPage from "@/pages/BookDetailPage";
import GeneratingPage from "@/pages/GeneratingPage";
import TakeQuizPage from "@/pages/TakeQuizPage";
import ResultsPage from "@/pages/ResultsPage";
import HistoryPage from "@/pages/HistoryPage";
import ProgressPage from "@/pages/ProgressPage";
import FlashcardsPage from "@/pages/FlashcardsPage";
import ChatPage from "@/pages/ChatPage";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<LibraryPage />} />
              <Route path="upload" element={<UploadPage />} />
              <Route path="books/:id" element={<BookDetailPage />} />
              <Route path="quiz/:quizId" element={<GeneratingPage />} />
              <Route path="quiz/:quizId/take" element={<TakeQuizPage />} />
              <Route path="results/:resultId" element={<ResultsPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="progress" element={<ProgressPage />} />
              <Route path="books/:id/flashcards" element={<FlashcardsPage />} />
              <Route path="books/:id/chat" element={<ChatPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
