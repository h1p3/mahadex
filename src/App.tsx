import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Header } from "./components/Header";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Home } from "./pages/Home";
import { CreateListing } from "./pages/CreateListing";
import { Sales } from "./pages/Sales";
import { ListingPage } from "./pages/ListingPage";
import Profile from "./pages/Profile";
import Mediators from "./pages/Mediators";
import Votes from "./pages/Votes";
import SellerAdDashboard from "./pages/SellerAdDashboard";
import AdminTargetingStats from "./pages/AdminTargetingStats";

function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-xl px-4 py-20 text-center">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
        <svg className="h-8 w-8 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
        </svg>
      </div>
      <h1 className="mb-2 text-6xl font-extrabold text-white">{t("notFound.title")}</h1>
      <p className="text-gray-500">{t("notFound.subtitle")}</p>
      <Link to="/" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02]">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
        </svg>
        {t("notFound.goHome")}
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-gray-950 text-white">
        <Header />
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/create" element={<CreateListing />} />
            <Route path="/sales" element={<Sales />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/listing/:id" element={<ListingPage />} />
            <Route path="/mediators" element={<Mediators />} />
            <Route path="/votes" element={<Votes />} />
            <Route path="/ads" element={<SellerAdDashboard />} />
            <Route path="/admin/targeting" element={<AdminTargetingStats />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </ErrorBoundary>
      </div>
    </BrowserRouter>
  );
}
