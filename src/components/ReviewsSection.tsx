import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getReviews, addReview } from "../services/api";
import { generateId } from "../utils/id";
import type { Review, Sale } from "../types";

interface ReviewsSectionProps {
  sale?: Sale;
  myAddress?: string;
  sellerAddress?: string;
}

const STAR = (fill: boolean) =>
  fill
    ? "text-emerald-400"
    : "text-gray-700";

export function ReviewsSection({ sale, myAddress, sellerAddress: propSellerAddress }: ReviewsSectionProps) {
  const { t } = useTranslation();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const sellerAddress = propSellerAddress || sale?.sellerAddress || "";
  const isBuyer = !!(myAddress && sale && myAddress === sale.buyerAddress);
  const alreadyReviewed = reviews.some((r) => r.reviewerAddress === myAddress);

  useEffect(() => {
    getReviews(sellerAddress).then(setReviews);
  }, [sellerAddress]);

  const handleSubmit = async () => {
    if (sending || !text.trim()) return;
    setSending(true);
    const review: Review = {
      id: generateId(),
      listingId: sale?.listingId || "",
      saleId: sale?.id || "",
      sellerAddress,
      reviewerAddress: myAddress || "",
      rating,
      text: text.trim(),
      createdAt: Date.now(),
    };
    const ok = await addReview(review);
    if (ok) {
      setReviews((prev) => [...prev, review]);
      setSubmitted(true);
      setShowForm(false);
      setText("");
    }
    setSending(false);
  };

  const avgRating = reviews.length > 0
    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
    : 0;

  return (
    <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-5 mt-3">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white">{t("reviews.title")}</h3>
        {reviews.length > 0 && (
          <span className="text-xs text-gray-500">
            ★ {avgRating.toFixed(1)} ({reviews.length})
          </span>
        )}
      </div>

      {reviews.length === 0 && (
        <p className="text-xs text-gray-600 mb-3">{t("reviews.empty")}</p>
      )}

      {reviews.length > 0 && (
        <div className="space-y-2 mb-3 max-h-40 overflow-y-auto">
          {reviews.map((r) => (
            <div key={r.id} className="rounded-xl border border-gray-800/40 bg-gray-900/40 p-3">
              <div className="flex items-center gap-1 mb-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <span key={s} className={`text-xs ${STAR(s <= r.rating)}`}>★</span>
                ))}
                <span className="text-[10px] text-gray-600 ml-2">{r.reviewerAddress.slice(0, 8)}...</span>
              </div>
              <p className="text-xs text-gray-400">{r.text}</p>
            </div>
          ))}
        </div>
      )}

      {isBuyer && sale?.status === "confirmed" && !alreadyReviewed && !submitted && !showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
        >
          {t("reviews.leaveReview")}
        </button>
      )}

      {showForm && (
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                onClick={() => setRating(s)}
                className={`text-sm transition-colors ${STAR(s <= rating)} hover:text-emerald-300`}
              >
                ★
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("reviews.placeholder")}
            rows={2}
            className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-3 py-2 text-xs text-white placeholder-gray-600 outline-none focus:border-emerald-500/40 transition-colors resize-none"
          />
          <div className="flex gap-2">
            <button
              onClick={handleSubmit}
              disabled={!text.trim() || sending}
              className="rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              {t("reviews.submit")}
            </button>
            <button
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-gray-800 px-3 py-1.5 text-xs text-gray-500 hover:text-white transition-colors"
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}

      {submitted && (
        <p className="text-xs text-emerald-400">{t("reviews.submitted")}</p>
      )}
    </div>
  );
}
