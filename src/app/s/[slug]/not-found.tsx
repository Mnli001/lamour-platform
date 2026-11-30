export default function GiftNotFound() {
  return (
    <main className="min-h-screen bg-[#1d090d] text-[#f4ede1] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
                <h1 className="font-serif text-3xl">Энэ бэлэг олдсонгүй</h1>
        <p className="text-sm text-[#e3c2ba]">
          Холбоос буруу бичигдсэн эсвэл музей хараахан нийтлэгдээгүй байна. Бэлэг илгээсэн хүнээсээ холбоосыг дахин асуугаарай.
        </p>
        <a href="/" className="btn btn-gilt px-5 py-3 text-sm">
          Өөрийн музейг бүтээх
        </a>
      </div>
    </main>
  );
}
