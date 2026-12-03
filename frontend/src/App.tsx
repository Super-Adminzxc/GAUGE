import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Header } from './components/Header';
import { SessionProvider } from './auth/SessionContext';
import { RequireSession } from './auth/RequireSession';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Workspace } from './pages/Workspace';

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <div className="app-shell">
          <Header />
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route
              path="/workspace"
              element={
                <RequireSession>
                  <Workspace />
                </RequireSession>
              }
            />
          </Routes>
        </div>
      </BrowserRouter>
    </SessionProvider>
  );
}
