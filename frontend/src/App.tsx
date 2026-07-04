import { BrowserRouter, Route, Routes } from "react-router-dom";
import { useCurrentUser } from "./hooks/useAuth";
import { Login } from "./pages/Login";
import { Layout } from "./components/Layout";
import { Dashboard } from "./pages/Dashboard";
import { CreateTraining } from "./pages/CreateTraining";
import { TrainingDetail } from "./pages/TrainingDetail";
import { Reports } from "./pages/Reports";
import { Assistant } from "./pages/Assistant";

export function App() {
  const { data: user, isLoading } = useCurrentUser();

  if (isLoading) return null;
  if (!user) return <Login />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="trainings/new" element={<CreateTraining />} />
          <Route path="trainings/:trainingId" element={<TrainingDetail />} />
          <Route path="reports" element={<Reports />} />
          <Route path="assistant" element={<Assistant />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
