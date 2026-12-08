import dynamic from "next/dynamic";
import type { Dispatch, SetStateAction } from "react";
import type { MuseumData } from "@/lib/schema";
import { editLink } from "@/lib/studio-storage";
import { StepTitle } from "./steps";

// Only step 5 needs checkout and the gift card (with the QR library): loaded when it opens.
const QPayCheckout = dynamic(() => import("../QPayCheckout"));
const QRGiftCard = dynamic(() => import("../QRGiftCard"));

/** Step 5: choose the link and pay, or, once published, the printable QR gift card. */
export default function PublishStep({
  draft, setDraft, editToken, phone, email, setPhone, setEmail, isPublished, publishedSlug, onSaveDraft, onPublished, setStep,
}: {
  draft: MuseumData;
  setDraft: Dispatch<SetStateAction<MuseumData>>;
  editToken: string;
  phone: string;
  email: string;
  setPhone: (v: string) => void;
  setEmail: (v: string) => void;
  isPublished: boolean;
  publishedSlug: string;
  onSaveDraft: () => Promise<string | null>;
  onPublished: (slug: string) => void;
  setStep: (n: number) => void;
}) {
  return (
    <div className="space-y-6">
      {!isPublished && <StepTitle title="Хаягаа сонгоод нийтэлнэ" />}

      {!isPublished ? (
        <QPayCheckout
          tier={draft.tier}
          slug={draft.slug}
          museumId={draft.id}
          editToken={editToken}
          phone={phone}
          email={email}
          onSlugChange={(s) => setDraft((p) => ({ ...p, slug: s }))}
          onSaveDraft={onSaveDraft}
          onPhoneChange={setPhone}
          onEmailChange={setEmail}
          onSuccess={(data) => onPublished(data.slug)}
        />
      ) : (
        /* Success Screen with Printable QR Card */
        <QRGiftCard
          slug={publishedSlug || draft.slug}
          him={draft.him}
          her={draft.her}
          start={draft.start}
          tier={draft.tier}
          email={email}
          editUrl={typeof window !== "undefined" ? editLink(window.location.origin, draft.id, editToken) : ""}
        />
      )}

      {!isPublished && (
        <div className="pt-4">
          <button onClick={() => setStep(4)} className="text-xs text-[#b39a93] hover:underline">
            Урьдчилан үзэх рүү буцах
          </button>
        </div>
      )}
    </div>
  );
}
