import dynamic from "next/dynamic";
import type { Dispatch, SetStateAction } from "react";
import type { MuseumData } from "@/lib/schema";
import { editLink } from "@/lib/studio-storage";

// Only step 5 needs the checkout and the finished gift: loaded when it opens.
// Each waits in its own place: otherwise the whole studio would hide behind the opening curtain meanwhile.
const waiting = () => (
  <div role="status" aria-label="Ачаалж байна" className="flex h-[60svh] items-center justify-center">
    <span aria-hidden="true" className="night-breath h-1.5 w-1.5 rounded-full bg-gilt-hi" />
  </div>
);
const QPayCheckout = dynamic(() => import("../QPayCheckout"), { loading: waiting });
const PaidGift = dynamic(() => import("./PaidGift"), { loading: waiting });

/** Step 5: choose the link and pay, or, once published, the finished gift and the ways to give it. */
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
      {!isPublished ? (
        <QPayCheckout
          names={`${draft.him} & ${draft.her}`}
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
        <PaidGift
          tier={draft.tier}
          slug={publishedSlug || draft.slug}
          him={draft.him}
          her={draft.her}
          start={draft.start}
          email={email}
          editUrl={typeof window !== "undefined" ? editLink(window.location.origin, draft.id, editToken) : ""}
          owner={{ museumId: draft.id, editToken }}
          onUpgraded={() => setDraft((p) => ({ ...p, tier: "3d" }))}
        />
      )}

      {!isPublished && (
        <div className="mx-auto hidden max-w-[420px] lg:block">
          <button onClick={() => setStep(4)} type="button" className="min-h-11 text-[0.9375rem] text-blush hover:text-gilt-hi link-quiet cursor-pointer">
            Буцах
          </button>
        </div>
      )}
    </div>
  );
}
