import Link from "next/link";
import LamourLogo from "@/components/LamourLogo";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-night text-ivory flex flex-col items-center justify-center px-6 py-16 text-center">
      <LamourLogo size="md" />
      <p className="mt-8 text-xs tracking-[0.24em] uppercase text-gilt-hi">404 • Хуудас олдсонгүй</p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl text-ivory">Энэ танхим олдсонгүй</h1>
      <p className="mt-4 max-w-md text-base text-blush leading-relaxed">
        Таны хайсан холбоос буруу эсвэл шилжсэн байж магадгүй. Нүүр хуудас руу буцаж өөрийн дурсамжийн музейг бүтээгээрэй.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn btn-gilt px-6 py-3 text-sm">
          Нүүр хуудас руу буцах
        </Link>
        <Link href="/create?tier=3d" className="btn btn-line px-6 py-3 text-sm">
          Музей бүтээх
        </Link>
      </div>
    </main>
  );
}
