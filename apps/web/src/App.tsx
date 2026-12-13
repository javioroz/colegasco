import { Navigate, Route, Routes } from "react-router-dom";
import AppPage from "./pages/AppPage";
import { useAuth } from "./auth";
import GroupPage from "./pages/GroupPage";
import GroupsPage from "./pages/GroupsPage";
import JoinPage from "./pages/JoinPage";
import LoginPage from "./pages/LoginPage";
import ResetPage from "./pages/ResetPage";

export default function App() {
  const { session } = useAuth();

  if (!session) {
    return (
      <main>
        <Routes>
          <Route path="/reset/:code" element={<ResetPage />} />
          <Route path="*" element={<LoginPage />} />
        </Routes>
      </main>
    );
  }
  // Cada página renderiza su propio <Header> (sticky) y su <main>.
  return (
    <Routes>
      <Route path="/" element={<GroupsPage />} />
      <Route path="/join/:code" element={<JoinPage />} />
      <Route path="/reset/:code" element={<main><ResetPage /></main>} />
      <Route path="/g/:id" element={<GroupPage />} />
      <Route path="/g/:id/:appId/:subId?" element={<AppPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
