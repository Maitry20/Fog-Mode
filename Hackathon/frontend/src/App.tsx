import { Route, Routes, useLocation } from 'react-router';
import { Header } from './components/Header';
import { HomePage } from './pages/HomePage';
import { SetupPage } from './pages/SetupPage';
import { TripPage } from './pages/TripPage';
import { TripsPage } from './pages/TripsPage';
import { StationsPage } from './pages/StationsPage';
import { BacktestPage } from './pages/BacktestPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  const { pathname } = useLocation();
  const isHome = pathname === '/';

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-card focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Header />
      <main
        id="main"
        className={isHome ? 'w-full' : 'mx-auto w-full max-w-6xl px-4 pb-16 pt-4 sm:px-6'}
      >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/watch" element={<SetupPage />} />
          <Route path="/trips" element={<TripsPage />} />
          <Route path="/stations" element={<StationsPage />} />
          <Route path="/trip/:id" element={<TripPage />} />
          <Route path="/backtest" element={<BacktestPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}
