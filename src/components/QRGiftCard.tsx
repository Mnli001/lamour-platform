"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

interface QRGiftCardProps {
  slug: string;
  him: string;
  her: string;
  start?: string;
  tier?: string;
}

export default function QRGiftCard({ slug, him, her, start, tier = "3d" }: QRGiftCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dataUrl, setDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const fullUrl = typeof window !== "undefined"
    ? `${window.location.origin}/s/${slug}`
    : `https://lamour.mn/s/${slug}`;

  useEffect(() => {
    generateCard();
  }, [slug, him, her, start]);

  async function generateCard() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = 1200;
    const height = 800;
    canvas.width = width;
    canvas.height = height;

    // 1. Background Luxury Gradient
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, "#191016");
    bgGrad.addColorStop(0.5, "#120d11");
    bgGrad.addColorStop(1, "#0d090d");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Double Luxury Gold Border
    ctx.strokeStyle = "#e8c38e";
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, width - 72, height - 72);

    ctx.strokeStyle = "rgba(232, 195, 142, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(46, 46, width - 92, height - 92);

    // Corner Ornaments
    const drawCorner = (x: number, y: number, r: number) => {
      ctx.strokeStyle = "#e8c38e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#e8c38e";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    };
    drawCorner(46, 46, 8);
    drawCorner(width - 46, 46, 8);
    drawCorner(46, height - 46, 8);
    drawCorner(width - 46, height - 46, 8);

    // 3. Top Wax Emblem & Title
    ctx.fillStyle = "#e8c38e";
    ctx.font = "italic 32px 'Cormorant Garamond', Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("✦ L'AMOUR ✦", width / 2, 110);

    ctx.font = "600 20px 'Inter', sans-serif";
    ctx.letterSpacing = "4px";
    ctx.fillStyle = "#ef9bb2";
    ctx.fillText("ХАЙРЫН ДУРСАМЖИЙН МУЗЕЙ", width / 2, 150);

    // 4. Couple Names
    ctx.font = "bold 64px 'Cormorant Garamond', Georgia, serif";
    ctx.fillStyle = "#fdf6ee";
    const coupleText = `${him || "Тэр"} & ${her || "Тэр"}`;
    ctx.fillText(coupleText, width / 2, 240);

    // Subtitle / Date
    if (start) {
      ctx.font = "400 22px 'Inter', sans-serif";
      ctx.fillStyle = "#d2beb5";
      ctx.fillText(`Дурсамж эхэлсэн өдөр: ${start}`, width / 2, 285);
    }

    // Divider line
    ctx.strokeStyle = "rgba(232, 195, 142, 0.4)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 180, 315);
    ctx.lineTo(width / 2 + 180, 315);
    ctx.stroke();

    // 5. Generate QR Code
    try {
      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 240,
        margin: 1,
        color: {
          dark: "#120d11",
          light: "#fcf6ee",
        },
      });

      const qrImg = new Image();
      qrImg.onload = () => {
        const qrSize = 240;
        const qrX = (width - qrSize) / 2;
        const qrY = 350;

        // Draw gold shadow / frame around QR
        ctx.fillStyle = "#e8c38e";
        ctx.fillRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 16);

        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

        // Instructions below QR
        ctx.font = "500 22px 'Inter', sans-serif";
        ctx.fillStyle = "#fdf6ee";
        ctx.textAlign = "center";
        ctx.fillText("Камераараа QR кодыг уншуулан бидний музейд зочлоорой", width / 2, 650);

        ctx.font = "italic 18px 'Cormorant Garamond', Georgia, serif";
        ctx.fillStyle = "#d4c0b7";
        ctx.fillText(fullUrl, width / 2, 690);

        // Footer note
        ctx.font = "400 15px 'Inter', sans-serif";
        ctx.fillStyle = "rgba(232, 195, 142, 0.7)";
        ctx.fillText("✦ Энэхүү музей нь үүрд та хоёрын нандин дурсамжийг хадгална ✦", width / 2, 740);

        setDataUrl(canvas.toDataURL("image/png"));
      };
      qrImg.src = qrDataUrl;
    } catch (err) {
      console.error("QR generation failed", err);
    }
  }

  function downloadPNG() {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `lamour-gift-card-${slug || "museum"}.png`;
    a.click();
  }

  function printCard() {
    if (!dataUrl) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>L'AMOUR Бэлгийн Карт</title>
          <style>
            body { margin: 0; display: flex; align-items: center; justify-content: center; height: 100vh; background: #000; }
            img { max-width: 95vw; max-height: 95vh; box-shadow: 0 0 30px rgba(0,0,0,0.8); }
            @media print {
              body { background: #fff; }
              img { width: 100%; max-width: 100%; height: auto; }
            }
          </style>
        </head>
        <body>
          <img src="${dataUrl}" onload="window.print()" />
        </body>
      </html>
    `);
    win.document.close();
  }

  function copyLink() {
    navigator.clipboard.writeText(fullUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="flex flex-col items-center gap-6 p-6 rounded-3xl bg-[#191016]/90 border border-[#e8c38e]/30 shadow-2xl max-w-2xl mx-auto text-center">
      <div className="space-y-2">
        <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold tracking-wider text-[#e8c38e] bg-[#e8c38e]/10 border border-[#e8c38e]/30">
          ✦ БЭЛЭН БОЛЛОО ✦
        </span>
        <h3 className="text-2xl sm:text-3xl font-serif font-bold text-[#fdf6ee]">
          Таны бэлгийн карт бэлэн боллоо!
        </h3>
        <p className="text-sm text-[#d2beb5]">
          Энэхүү картыг хэвлэж цэцэг эсвэл бэлгэндээ хавсарган өгвөл хайртай хүн тань утсаараа уншуулан өөрсдийн музейд шууд нэвтэрнэ.
        </p>
      </div>

      {/* Hidden high-res canvas */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Responsive visual preview */}
      {dataUrl ? (
        <div className="relative rounded-2xl overflow-hidden border border-[#e8c38e]/40 shadow-2xl group cursor-pointer transition hover:scale-[1.01]" onClick={downloadPNG}>
          <img src={dataUrl} alt="L'AMOUR Gift Card" className="w-full max-w-lg object-contain rounded-2xl" />
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2 text-white font-semibold text-sm">
            <span>💾 Зургаар татах (PNG)</span>
          </div>
        </div>
      ) : (
        <div className="w-full h-64 flex items-center justify-center text-[#e8c38e]">
          Карт бэлтгэж байна...
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center justify-center gap-3 w-full">
        <button
          onClick={downloadPNG}
          className="px-5 py-3 rounded-full text-sm font-bold bg-gradient-to-r from-[#e8c38e] to-[#f6dcae] text-[#120d11] hover:brightness-105 transition shadow-lg flex items-center gap-2"
        >
          <span>💾</span>
          <span>Картыг татах (PNG)</span>
        </button>

        <button
          onClick={printCard}
          className="px-5 py-3 rounded-full text-sm font-semibold text-[#fdf6ee] bg-white/10 hover:bg-white/20 border border-[#e8c38e]/30 transition flex items-center gap-2"
        >
          <span>🖨️</span>
          <span>Хэвлэх</span>
        </button>

        <button
          onClick={copyLink}
          className="px-5 py-3 rounded-full text-sm font-semibold text-[#e8c38e] bg-[#120d11] hover:bg-white/5 border border-[#e8c38e]/40 transition flex items-center gap-2"
        >
          <span>{copied ? "✓" : "🔗"}</span>
          <span>{copied ? "Хуулагдлаа!" : "Бэлгийн линк хуулах"}</span>
        </button>
      </div>

      <div className="w-full pt-4 border-t border-white/10 flex items-center justify-between text-xs text-[#bfa99f]">
        <span>Бэлгийн линк:</span>
        <a href={fullUrl} target="_blank" rel="noopener noreferrer" className="text-[#e8c38e] hover:underline truncate max-w-xs sm:max-w-md font-mono">
          {fullUrl}
        </a>
      </div>
    </div>
  );
}
