export default function GiftNotFound() {
  return (
    <main className="min-h-screen bg-[#120d11] text-[#fdf6ee] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <div className="text-4xl">💌</div>
        <h1 className="font-serif text-2xl font-bold">Энэ бэлэг олдсонгүй</h1>
        <p className="text-sm text-[#d2beb5]">
          Холбоос буруу бичигдсэн эсвэл музей хараахан нийтлэгдээгүй байна. Бэлэг илгээсэн хүнээсээ холбоосыг дахин асуугаарай.
        </p>
        <a href="/" className="inline-block px-5 py-2.5 rounded-full text-xs font-bold bg-[#e8c38e] text-[#120d11]">
          Өөрийн музейг бүтээх →
        </a>
      </div>
    </main>
  );
}
