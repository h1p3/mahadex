import { useState } from "react";
import { useTranslation } from "react-i18next";
import { uploadImageToIPFS } from "../services/pinata";
import { useAuthStore } from "../store/authStore";

interface Props {
  onSubmitted: () => void;
  onCancel: () => void;
}

export function MediatorApplyForm({ onSubmitted, onCancel }: Props) {
  const { t } = useTranslation();
  const token = useAuthStore((s) => s.token);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [description, setDescription] = useState("");
  const [bondTxId, setBondTxId] = useState("");
  const [passportFiles, setPassportFiles] = useState<File[]>([]);
  const [passportPreviews, setPassportPreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileAdd = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const valid = files.filter((f) => ["image/jpeg", "image/png", "image/webp"].includes(f.type));
    if (valid.length !== files.length) { setError("Only JPEG, PNG, WEBP allowed"); return; }
    if (valid.some((f) => f.size > 10 * 1024 * 1024)) { setError("Max 10MB per file"); return; }
    setPassportFiles((prev) => [...prev, ...valid]);
    valid.forEach((f) => {
      const reader = new FileReader();
      reader.onload = (ev) => setPassportPreviews((prev) => [...prev, ev.target?.result as string]);
      reader.readAsDataURL(f);
    });
    setError(null);
  };

  const removeFile = (idx: number) => {
    setPassportFiles((prev) => prev.filter((_, i) => i !== idx));
    setPassportPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    if (!name.trim() || !description.trim()) { setError("Name and description are required"); return; }
    setSubmitting(true);
    setError(null);
    try {
      let passportImages: string[] = [];
      if (passportFiles.length > 0) {
        setUploading(true);
        for (const file of passportFiles) {
          const result = await uploadImageToIPFS(file);
          passportImages.push(result.cid);
        }
        setUploading(false);
      }
      const authHeader = token ? `Bearer ${token}` : "";
      const res = await fetch("/api/mediators/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          name: name.trim(),
          bio: bio.trim(),
          description: description.trim(),
          passportImages,
          bondTxId: bondTxId.trim() || undefined,
        }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || "Failed to submit"); }
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
      setUploading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-950 p-6">
      <h3 className="text-lg font-bold text-white mb-1">Apply as Mediator</h3>
      <p className="text-sm text-gray-500 mb-6">Submit your application for community review.</p>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">Name *</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name or pseudonym"
            className="w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-4 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition-colors focus:border-emerald-600/50" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">Bio</label>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Brief background, expertise, languages..." rows={3}
            className="w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-4 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition-colors focus:border-emerald-600/50 resize-none" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">Why do you want to be a mediator? *</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your experience with dispute resolution, knowledge of the marketplace, and why the community should trust you..." rows={4}
            className="w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-4 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition-colors focus:border-emerald-600/50 resize-none" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">Identity verification (passport / ID)</label>
          <p className="text-xs text-gray-600 mb-2">Upload scanned copies or photos of your identity document. Images are stored on IPFS and visible only to the community for verification.</p>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-gray-700/60 bg-gray-800/30 px-4 py-3 text-sm text-gray-500 hover:border-gray-600 hover:text-gray-400 transition-colors">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
            </svg>
            {passportFiles.length > 0 ? `${passportFiles.length} file(s) selected` : "Upload passport / ID images"}
            <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={handleFileAdd} className="hidden" />
          </label>
          {passportPreviews.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {passportPreviews.map((src, i) => (
                <div key={i} className="relative group">
                  <img src={src} alt={`Passport ${i}`} className="h-20 w-20 rounded-lg object-cover border border-gray-800/60" />
                  <button onClick={() => removeFile(i)}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500/80 text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity">
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">USE stake transaction ID (optional)</label>
          <input value={bondTxId} onChange={(e) => setBondTxId(e.target.value)} placeholder="Ergo transaction ID of your USE stake"
            className="w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-4 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition-colors focus:border-emerald-600/50 font-mono text-xs" />
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-2.5">
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      <div className="mt-6 flex gap-3">
        <button onClick={onCancel}
          className="flex-1 rounded-xl border border-gray-700/50 bg-gray-800/30 px-4 py-2.5 text-sm font-medium text-gray-400 transition-colors hover:border-gray-600 hover:text-gray-300">
          Cancel
        </button>
        <button onClick={handleSubmit} disabled={submitting || uploading}
          className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-emerald-500/25 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100">
          {uploading ? "Uploading images..." : submitting ? "Submitting..." : "Submit Application"}
        </button>
      </div>
    </div>
  );
}
