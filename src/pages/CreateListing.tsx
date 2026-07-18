import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import DOMPurify from "dompurify";
import { useAppStore } from "../store/appStore";
import { useWalletStore } from "../store/walletStore";
import { addListing as apiAddListing } from "../services/api";
import { generateId } from "../utils/id";
import { uploadImageToIPFS, isPinataConfigured } from "../services/pinata";
import type { Listing } from "../types";

function FieldLabel({ label, required, hint }: { label: string; required?: boolean; hint?: string }) {
  return (
    <div className="mb-1.5 flex items-center justify-between">
      <label className="text-sm font-medium text-gray-300">
        {label}
        {required && <span className="ml-0.5 text-emerald-400">*</span>}
      </label>
      {hint && <span className="text-[11px] text-gray-600">{hint}</span>}
    </div>
  );
}

export function CreateListing() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { connected, address } = useWalletStore();
  const addListing = useAppStore((s) => s.addListing);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [assetClass, setAssetClass] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pinataConfigured = isPinataConfigured();

  const allFieldsFilled = title.trim() && description.trim() && price;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(file.type)) {
      alert(t("createListing.alertInvalidFileType"));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert(t("createListing.alertFileTooLarge"));
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setImageUrl("");
  };

  const uploadImage = async (): Promise<string | null> => {
    if (!imageFile || !pinataConfigured) return null;
    setUploading(true);
    try {
      const result = await uploadImageToIPFS(imageFile);
      setImageUrl(result.url);
      return result.url;
    } catch (err) {
      console.error("Image upload failed:", err);
      alert(t("createListing.alertUploadFailed"));
      return null;
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!connected || !address) {
      alert(t("common.pleaseConnectWallet"));
      return;
    }

    const trimmedTitle = DOMPurify.sanitize(title.trim());
    const trimmedDesc = DOMPurify.sanitize(description.trim());
    if (!trimmedTitle || !trimmedDesc || !price) {
      alert(t("createListing.alertFillFields"));
      return;
    }

    const priceNum = parseFloat(price);
    if (isNaN(priceNum) || priceNum <= 0) {
      alert(t("createListing.alertInvalidPrice"));
      return;
    }

    setSubmitting(true);

    try {
      let finalImageUrl = imageUrl;
      if (imageFile && pinataConfigured && !finalImageUrl) {
        finalImageUrl = (await uploadImage()) || "";
      }

      const listing: Listing = {
        id: generateId(),
        title: trimmedTitle,
        description: trimmedDesc,
        price: price.trim(),
        sellerAddress: address,
        imageUrl: finalImageUrl || undefined,
        imageCid: finalImageUrl
          ? finalImageUrl.split("/ipfs/").pop()?.split("?")[0]
          : undefined,
        createdAt: Date.now(),
        assetClass: assetClass || undefined,
        jurisdiction: jurisdiction || undefined,
        acceptedMediators: [],
      };

      const cid = await apiAddListing(listing);
      if (cid) listing.cid = cid;

      addListing(listing);

      navigate(`/listing/${listing.id}`);
    } catch (err) {
      console.error("Failed to create listing:", err);
      alert(t("createListing.alertFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">{t("createListing.title")}</h1>
        <p className="mt-2 text-sm text-gray-500 max-w-md mx-auto">
          {t("createListing.subtitle")}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-6 space-y-6">
          <div className="flex items-center gap-2 border-b border-gray-800/50 pb-4">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/20">
              <svg className="h-3.5 w-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
              </svg>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{t("createListing.itemDetails")}</h2>
              <p className="text-[11px] text-gray-600">{t("createListing.itemDetailsSub")}</p>
            </div>
          </div>

          <div>
            <FieldLabel label={t("createListing.fieldTitle")} required hint={t("createListing.charCount", { count: title.length, max: 120 })} />
            <input
              type="text" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder={t("createListing.titlePlaceholder")}
              maxLength={120}
              className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-sm text-white placeholder-gray-600 transition-all duration-200 focus:border-emerald-500/50 focus:bg-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/20"
              required
            />
          </div>

          <div>
            <FieldLabel label={t("createListing.fieldDescription")} required hint={t("createListing.charCount", { count: description.length, max: 2000 })} />
            <textarea
              value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={t("createListing.descriptionPlaceholder")}
              rows={4} maxLength={2000}
              className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-sm text-white placeholder-gray-600 transition-all duration-200 focus:border-emerald-500/50 focus:bg-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/20 resize-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel label={t("createListing.fieldPrice")} required />
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-600 font-medium">⧫</span>
                <input
                  type="number" step="0.001" min="0.001" value={price} onChange={(e) => setPrice(e.target.value)}
                  placeholder={t("createListing.pricePlaceholder")}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900/50 pl-8 pr-4 py-3 text-sm text-white placeholder-gray-600 transition-all duration-200 focus:border-emerald-500/50 focus:bg-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/20"
                  required
                />
              </div>
            </div>
            <div>
              <FieldLabel label={t("createListing.fieldAssetClass")} />
              <select value={assetClass} onChange={(e) => setAssetClass(e.target.value)}
                className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-sm text-white transition-all duration-200 focus:border-emerald-500/50 focus:bg-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/20">
                <option value="">{t("createListing.assetSelect")}</option>
                <option value="collectibles">{t("createListing.assetCollectibles")}</option>
                <option value="electronics">{t("createListing.assetElectronics")}</option>
                <option value="real-estate">{t("createListing.assetRealEstate")}</option>
                <option value="vehicles">{t("createListing.assetVehicles")}</option>
                <option value="art">{t("createListing.assetArt")}</option>
                <option value="other">{t("createListing.assetOther")}</option>
              </select>
            </div>
          </div>

          <div>
            <FieldLabel label={t("createListing.fieldJurisdiction")} />
            <input type="text" value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value)}
              placeholder={t("createListing.jurisdictionPlaceholder")} maxLength={60}
              className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-sm text-white placeholder-gray-600 transition-all duration-200 focus:border-emerald-500/50 focus:bg-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/20" />
          </div>
        </div>

        <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-gray-800/50 pb-4">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/10 border border-cyan-500/20">
              <svg className="h-3.5 w-3.5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.41a2.25 2.25 0 013.182 0l2.909 2.91m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
              </svg>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{t("createListing.imageSection")}</h2>
              <p className="text-[11px] text-gray-600">{t("createListing.imageSubtitle")}</p>
            </div>
          </div>

          {pinataConfigured ? (
            <div>
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleFileSelect} className="hidden" />
              {imagePreview ? (
                <div className="relative overflow-hidden rounded-xl border border-gray-800">
                  <img src={imagePreview} alt={t("createListing.imagePreview")} className="h-44 w-full object-cover" />
                  <button type="button" onClick={() => { setImageFile(null); setImagePreview(null); setImageUrl(""); }}
                    className="absolute right-2 top-2 rounded-lg bg-gray-900/80 backdrop-blur-sm px-3 py-1.5 text-xs font-medium text-gray-300 border border-gray-700/50 hover:bg-gray-800 transition-colors">
                    {t("createListing.imageRemove")}
                  </button>
                  <div className="absolute bottom-2 left-2 rounded-lg bg-gray-900/60 backdrop-blur-sm px-2 py-1 text-[10px] text-gray-400 border border-gray-700/30">
                    {imageFile?.name}
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => fileInputRef.current?.click()}
                  className="group flex w-full cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed border-gray-800 bg-gray-900/30 px-4 py-10 text-sm text-gray-600 transition-all duration-200 hover:border-emerald-500/30 hover:bg-gray-900/50 hover:text-gray-400">
                  <svg className="h-6 w-6 transition-colors duration-200 group-hover:text-emerald-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>
                  <span className="text-sm">{t("createListing.imageUploadText")}</span>
                </button>
              )}
            </div>
          ) : (
            <div>
              <input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)}
                placeholder={t("createListing.imageUrlPlaceholder")}
                className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-sm text-white placeholder-gray-600 transition-all duration-200 focus:border-emerald-500/50 focus:bg-gray-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/20" />
              <p className="mt-2 text-xs text-yellow-600/80 flex items-center gap-1.5">
                <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                </svg>
                {t("createListing.pinataWarning")}
              </p>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900/50 to-gray-950/50 p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/20">
              <svg className="h-4 w-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
              </svg>
            </div>
            <div className="space-y-1 text-sm text-gray-500">
              <p className="font-medium text-gray-300 text-sm">{t("createListing.howItWorks")}</p>
              <ul className="space-y-1">
                <li className="flex items-center gap-2">
                  <span className="inline-block h-1 w-1 rounded-full bg-emerald-500/50" />
                  {t("createListing.howStored")}
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block h-1 w-1 rounded-full bg-emerald-500/50" />
                  {t("createListing.howEscrow")}
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block h-1 w-1 rounded-full bg-emerald-500/50" />
                  {t("createListing.howConfirm")}
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block h-1 w-1 rounded-full bg-emerald-500/50" />
                  {t("createListing.howFee")}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <button type="submit" disabled={!connected || submitting || uploading || !allFieldsFilled}
          className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-500/25 transition-all duration-200 hover:shadow-emerald-500/35 hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 disabled:shadow-none">
          <span className="relative z-10 flex items-center justify-center gap-2">
            {uploading ? (
              <>
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                {t("createListing.uploadingImage")}
              </>
            ) : submitting ? (
              <>
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                {t("createListing.creatingListing")}
              </>
            ) : connected ? (
              <>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                {t("createListing.submitText")}
              </>
            ) : (
              t("createListing.submitConnectFirst")
            )}
          </span>
        </button>
      </form>
    </main>
  );
}
