import type { ReactNode } from "react";
import { FREE_ROOM_MINUTES } from "@/lib/friend-room";
import { FeedbackLink } from "@/components/Feedback";
import LamourLogo from "@/components/LamourLogo";
import { CONTACT_INSTAGRAM, DELETE_AFTER_CLOSED_DAYS, STORAGE_DAYS } from "@/lib/site";

export const metadata = {
  title: "Үйлчилгээний нөхцөл ба нууцлал — L'AMOUR",
  description: "L'AMOUR музейн хадгалах хугацаа, төлбөр буцаах журам, таны мэдээллийг хэрхэн ашигладаг тухай.",
  alternates: { canonical: "/terms" },
  openGraph: {
    title: "Үйлчилгээний нөхцөл ба нууцлал — L'AMOUR",
    description: "L'AMOUR музейн хадгалах хугацаа, төлбөр буцаах журам, таны мэдээллийг хэрхэн ашигладаг тухай.",
  },
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 border-t border-gilt/20 pt-8">
      <h2 className="font-display text-2xl sm:text-3xl text-ivory">{title}</h2>
      <div className="mt-4 space-y-4 text-base leading-relaxed text-blush">{children}</div>
    </section>
  );
}

export default function TermsPage() {
  const contact = CONTACT_INSTAGRAM ? (
    <a href={`https://instagram.com/${CONTACT_INSTAGRAM}`} target="_blank" rel="noopener noreferrer" className="text-gilt-hi underline">
      Instagram: @{CONTACT_INSTAGRAM}
    </a>
  ) : null;

  return (
    <div className="min-h-screen bg-wall text-ivory">
      <header className="px-5 sm:px-8 py-5 border-b border-gilt/20">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <a href="/" aria-label="L'AMOUR нүүр хуудас" className="inline-flex min-h-11 items-center">
            <LamourLogo size="sm" />
          </a>
          <a href="/" className="inline-flex min-h-11 items-center text-sm text-mute hover:text-ivory transition-colors">
            Нүүр хуудас
          </a>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 sm:px-8 py-12 space-y-10">
        <div>
          <h1 className="font-display text-4xl sm:text-5xl">Үйлчилгээний нөхцөл ба нууцлал</h1>
          <p className="mt-4 text-base text-mute">Сүүлд шинэчилсэн: 2026 оны 12 сарын 25</p>
          <nav aria-label="Агуулга" className="mt-6 flex flex-wrap gap-x-6 text-sm">
            {[
              ["#service", "Үйлчилгээ"],
              ["#storage", "Хадгалах хугацаа"],
              ["#refund", "Төлбөр буцаах"],
              ["#privacy", "Нууцлал"],
              ["#contact", "Холбоо барих"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="inline-flex min-h-11 items-center text-gilt-hi underline underline-offset-4">
                {label}
              </a>
            ))}
          </nav>
        </div>

        <Section id="service" title="Үйлчилгээ">
          <p>
            L&apos;AMOUR нь таны оруулсан нэр, зураг, бичлэг, захидлаар хоёр хүний дурсамжийн музей бүтээж, түүнийг холбоос болон QR
            картаар бэлэглэх боломж олгодог дижитал үйлчилгээ юм.
          </p>
          <p>
            Музейг бүтээх, урьдчилан үзэх нь үнэгүй. Музейгээ нийтлэх үедээ нэг удаа төлнө. Үнийг төлбөрийн алхамд, төлөхөөс өмнө
            харуулна. Төлбөрийг QPay-ээр хүлээн авна.
          </p>
          <p>
            1D Цомгийг нэг утаснаас үзнэ. 2D Музей, 3D Ордонд хоёр хүн зэрэг орж болно. 3D Ордны «5 найзтай» багцад тав хүртэл хүн орно. Төлсөн бэлгээ үнийн
            зөрүүг нь төлөөд 3D болгох, эсвэл 5 найзтай багц болгож болно. Тэгэхэд холбоос, QR карт хэвээрээ үлдэж, {STORAGE_DAYS} хоног шинээр эхэлнэ.
          </p>
          <p>Бэлэггүй нээсэн найзуудын өрөө бол туршилт: хоёр дахь хүн орсноос хойш {FREE_ROOM_MINUTES} минут үнэгүй ажиллана.</p>
          <p>
            Та зөвхөн өөрийн эзэмшдэг, эсвэл ашиглах зөвшөөрөлтэй зураг, бичлэг, дууг оруулна. Бусдын эрхийг зөрчсөн, хууль бус, хэн
            нэгнийг доромжилсон агуулгатай музейг бид анхааруулгагүйгээр хааж болно.
          </p>
        </Section>

        <Section id="storage" title="Хадгалах хугацаа">
          <p>
            Музей <strong className="text-ivory">нийтлэгдсэн өдрөөс хойш {STORAGE_DAYS} хоног</strong> нээлттэй байна. Энэ хугацаанд
            бэлгийн холбоос болон QR карт ажиллана, та засварлах хувийн холбоосоороо зураг, захидлаа шинэчилж болно.
          </p>
          <p>
            {STORAGE_DAYS} хоногийн дараа музей хаагдаж, холбоос болон QR картаар нээгдэхээ болино. Хаагдсанаас хойш{" "}
            <strong className="text-ivory">{DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгаагүй бол зураг, бичлэг нь бүрмөсөн устаж</strong>,
            дахин сэргээх боломжгүй болно. Хадгалж үлдэхийг хүссэн зураг, бичлэгийнхээ эх хувийг өөртөө хадгалаарай.
          </p>
          <p>
            Музейг хаагдахаас өмнө эсвэл хаагдсанаас хойш {DELETE_AFTER_CLOSED_DAYS} хоногийн дотор дахин {STORAGE_DAYS} хоногоор <strong className="text-ivory">сунгаж</strong>{" "}
            болно. Сунгалтын үнэ анхны үнийн тал бөгөөд төлбөрийн алхамд харагдана. Хугацаа дуусахаас 5 хоногийн өмнөөс музей дотор
            сануулга гарна. Хаагдахаас өмнө сунгавал үлдсэн хоног алга болохгүй, шинэ хугацаа дээр нь нэмэгдэнэ.
          </p>
        </Section>

        <Section id="refund" title="Төлбөр буцаах">
          <p>
            Музей бол таны захиалгаар бүтсэн дижитал бэлэг тул нийтлэгдсэний дараа төлбөрийг буцаахгүй. Нэг л тохиолдол бий:{" "}
            <strong className="text-ivory">манай талын техникийн алдаа</strong>.
          </p>
          <p>
            Төлбөр төлөгдсөн атал музей нийтлэгдээгүй, эсвэл холбоос, QR карт ажиллахгүй байвал төлснөөс хойш 7 хоногийн дотор бидэнд
            мэдэгдээрэй. Бид алдааг засна. Засаж чадахгүй бол төлбөрийг бүтнээр нь буцаана.
          </p>
          <p>Загвар таалагдаагүй, бодлоо өөрчилсөн, буруу зураг оруулсан зэрэг шалтгаанаар төлбөр буцаахгүй. Зураг, захидлаа та өөрөө хэдийд ч засаж болно.</p>
        </Section>

        <Section id="privacy" title="Нууцлал">
          <p>Бид зөвхөн музейг бүтээж, ажиллуулахад хэрэгтэй мэдээллийг хадгална:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li>Та хоёрын нэр, танилцсан өдөр, захидал, таны оруулсан зураг, бичлэг, дуу.</li>
            <li>Хэрэв та бичсэн бол сэргээх утасны дугаар эсвэл имэйл.</li>
            <li>Төлбөрийн дүн, төлөв, гүйлгээний дугаар.</li>
            <li>Санал хүсэлтэд бичсэн үг, хариу авахаар үлдээсэн утас эсвэл Instagram. Үүнийг бид Telegram-аар хүлээн авч уншина.</li>
          </ul>
          <p>
            Сайтаа ойлгомжтой болгохын тулд хүмүүс аль алхам хүртэл явж, аль хуудсыг хэр удаан үзсэнийг тоолдог. Үүнд утас уу,
            компьютер үү, хаанаас орж ирсэн нь л бичигдэнэ. Нэр, зураг, захидал чинь орохгүй.
          </p>
          <p>
            Картын болон банкны мэдээллийг бид авдаггүй, хадгалдаггүй. Төлбөрийг QPay болон Wire.mn боловсруулна.
          </p>
          <p>
            <strong className="text-ivory">Бэлгийн холбоосыг мэддэг хүн бүр музейг үзэж чадна.</strong> Музейг хайлтын системд
            харуулахгүй, гэхдээ холбоосоо зөвхөн үзүүлэхийг хүссэн хүндээ өгөөрэй. Засварлах хувийн холбоосыг хэнд ч бүү өг: түүгээр
            музейг өөрчилж болно.
          </p>
          <p>
            3D бэлгийн найзуудын өрөө тусдаа холбоостой. Түүгээр орсон хүн хоёр нэр, ханан дээрх зураг, бичлэг, гарчгийг чинь харна.
            Захидал, дуу хоолой, бэлгийн холбоос чинь харагдахгүй. Өрөөнд нэмж өлгөсөн зураг бүгд гарахад устна.
          </p>
          <p>
            Ноорог таны төхөөрөмжийн хөтөч дээр хадгалагдана. Хоёулаа зэрэг орох үеийн чат, хөдөлгөөн хоёр төхөөрөмжийн хооронд
            дамждаг бөгөөд бид хадгалдаггүй.
          </p>
          <p>
            Бид таны мэдээллийг зар сурталчилгаанд ашиглахгүй, гуравдагч этгээдэд худалдахгүй. Мэдээлэл гадаад дахь үүлэн сервер дээр
            хадгалагдана. Музей болон оруулсан зураг, бичлэгээ устгуулахыг хүсвэл бидэнд мэдэгдээрэй.
          </p>
        </Section>

        <Section id="contact" title="Холбоо барих">
          {contact ? (
            <p>Асуулт, техникийн алдаа, буцаалт, мэдээлэл устгуулах хүсэлтээ энд илгээнэ үү: {contact}</p>
          ) : (
            <p>Холбоо барих хаяг удахгүй нэмэгдэнэ.</p>
          )}
          <FeedbackLink className="inline-flex min-h-11 items-center text-gilt-hi underline lg:hidden" />
        </Section>
      </main>
    </div>
  );
}
