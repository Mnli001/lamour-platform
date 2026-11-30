import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { DATA_DIR } from "@/lib/ops";
import { localStoreFile } from "@/lib/supabase";

/** Downloads the live db.json, or one of the daily copies (?file=db-YYYY-MM-DD.json). Admin only. */
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });

  const name = new URL(req.url).searchParams.get("file");
  if (name && !/^db-\d{4}-\d{2}-\d{2}\.json$/.test(name)) return NextResponse.json({ error: "Буруу файл." }, { status: 400 });
  const file = name ? path.join(DATA_DIR, "backups", name) : localStoreFile();

  try {
    const data = await fs.readFile(file);
    const download = name || `db-live-${new Date().toISOString().slice(0, 16).replace(":", "")}.json`;
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${download}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Файл олдсонгүй." }, { status: 404 });
  }
}
