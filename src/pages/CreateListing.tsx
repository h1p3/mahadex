import { useState, useRef } from "react";
import DOMPurify from "dompurify";
import { useAppStore } from "../store/appStore";
import { useWalletStore } from "../store/walletStore";
import { addListingToOrbitDB } from "../services/orbitdb";
import { uploadImageToIPFS, isPinataConfigured } from "../services/pinata";
import type { Listing } from "../types";

export function CreateListing() {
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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(file.type)) {
      alert("Unsupported file type. Use JPEG, PNG, WEBP, or GIF.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert("File too large. Max 10MB.");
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
      alert("Image upload failed. You can still create the listing without an image.");
      return null;
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!connected || !address) {
      alert("Please connect your wallet first");
      return;
    }

    const trimmedTitle = DOMPurify.sanitize(title.trim());
    const trimmedDesc = DOMPurify.sanitize(description.trim());
    if (!trimmedTitle || !trimmedDesc || !price) {
      alert("Please fill all required fields");
      return;
    }

    const priceNum = parseFloat(price);
    if (isNaN(priceNum) || priceNum <= 0) {
      alert("Price must be a positive number");
      return;
    }

    setSubmitting(true);

    try {
      let finalImageUrl = imageUrl;
      if (imageFile && pinataConfigured && !finalImageUrl) {
        finalImageUrl = (await uploadImage()) || "";
      }

      const listing: Listing = {
        id: crypto.randomUUID(),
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
      };

      const cid = await addListingToOrbitDB(listing);
      if (cid) listing.cid = cid;

      addListing(listing);

      setTitle("");
      setDescription("");
      setPrice("");
      setImageFile(null);
      setImagePreview(null);
      setImageUrl("");
      setAssetClass("");
      setJurisdiction("");

      alert(`Listing created!${cid ? " (synced to OrbitDB)" : ""}`);
    } catch (err) {
      console.error("Failed to create listing:", err);
      alert("Failed to create listing. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-2 text-3xl font-bold text-white">Create Listing</h1>
      <p className="mb-8 text-sm text-gray-500">
        Free to list. 3.7% fee charged only when the item sells.
      </p>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-300">
            Title *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Vintage watch, collectible coin..."
            maxLength={120}
            className="w-full rounded-lg border border-gray-700 bg-gray-800 px-4 py-3 text-white placeholder-gray-500 transition focus:border-emerald-500 focus:outline-none"
            required
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-300">
            Description *
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your item in detail..."
            rows={4}
            maxLength={2000}
            className="w-full rounded-lg border border-gray-700 bg-gray-800 px-4 py-3 text-white placeholder-gray-500 transition focus:border-emerald-500 focus:outline-none"
            required
          />
          <p className="mt-1 text-right text-xs text-gray-600">
            {description.length}/2000
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-300">
              Price (ERG) *
            </label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0.000"
              className="w-full rounded-lg border border-gray-700 bg-gray-800 px-4 py-3 text-white placeholder-gray-500 transition focus:border-emerald-500 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-300">
              Asset Class
            </label>
            <select
              value={assetClass}
              onChange={(e) => setAssetClass(e.target.value)}
              className="w-full rounded-lg border border-gray-700 bg-gray-800 px-4 py-3 text-white transition focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Select...</option>
              <option value="collectibles">Collectibles</option>
              <option value="electronics">Electronics</option>
              <option value="real-estate">Real Estate</option>
              <option value="vehicles">Vehicles</option>
              <option value="art">Art</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-300">
            Image
          </label>

          {pinataConfigured ? (
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileSelect}
                className="hidden"
              />
              {imagePreview ? (
                <div className="relative">
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="h-40 w-full rounded-lg object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setImageFile(null);
                      setImagePreview(null);
                      setImageUrl("");
                    }}
                    className="absolute right-2 top-2 rounded-full bg-gray-900/80 px-2 py-1 text-xs text-white"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center rounded-lg border-2 border-dashed border-gray-700 bg-gray-800/50 px-4 py-8 text-sm text-gray-500 transition hover:border-gray-600 hover:text-gray-400"
                >
                  Click to upload image (JPEG, PNG, WEBP — max 10MB)
                </button>
              )}
            </div>
          ) : (
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://example.com/image.jpg"
              className="w-full rounded-lg border border-gray-700 bg-gray-800 px-4 py-3 text-white placeholder-gray-500 transition focus:border-emerald-500 focus:outline-none"
            />
          )}
          {!pinataConfigured && (
            <p className="mt-1 text-xs text-yellow-500">
              Pinata not configured. Use a direct image URL or set VITE_PINATA_API_KEY.
            </p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-300">
            Jurisdiction
          </label>
          <input
            type="text"
            value={jurisdiction}
            onChange={(e) => setJurisdiction(e.target.value)}
            placeholder="e.g. US, EU, global"
            maxLength={60}
            className="w-full rounded-lg border border-gray-700 bg-gray-800 px-4 py-3 text-white placeholder-gray-500 transition focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4 text-sm text-gray-400">
          <strong className="text-white">How it works:</strong>
          <ol className="mt-2 list-inside list-decimal space-y-1">
            <li>Your listing is stored on IPFS/OrbitDB (free)</li>
            <li>Buyer pays the listed price to an escrow contract</li>
            <li>You confirm within 24h or funds auto-refund to buyer</li>
            <li>3.7% fee deducted on-chain, NFT receipt minted to buyer</li>
          </ol>
        </div>

        <button
          type="submit"
          disabled={!connected || submitting || uploading}
          className="w-full rounded-lg bg-emerald-500 px-6 py-3 font-medium text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading
            ? "Uploading image..."
            : submitting
            ? "Creating..."
            : connected
            ? "Create Listing (Free)"
            : "Connect Wallet First"}
        </button>
      </form>
    </main>
  );
}
