import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Header } from "./components/Header";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Home } from "./pages/Home";
import { CreateListing } from "./pages/CreateListing";
import { Sales } from "./pages/Sales";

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
            <Route
              path="*"
              element={
                <main className="mx-auto max-w-xl px-4 py-16 text-center">
                  <h1 className="mb-2 text-4xl font-bold text-white">404</h1>
                  <p className="text-gray-500">Page not found</p>
                </main>
              }
            />
          </Routes>
        </ErrorBoundary>
      </div>
    </BrowserRouter>
  );
}
