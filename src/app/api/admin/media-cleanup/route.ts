import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { isAdmin } from "@/lib/admin";
import { readJson } from "@/lib/http";
import { logError } from "@/lib/ops";
import { deleteObject } from "@/lib/r2";
import { applyMediaCleanup, isReadOnly, planMediaCleanup, READ_ONLY } from "@/lib/supabase";

/** Planning throws when the database did not hand over every row; nothing has been changed then. */
async function stopped(err: unknown) {
  await logError("Media cleanup error:", err);
  return NextResponse.json({ error: "Цэвэрлэгээ дуусаагүй. Дахин ажиллуулахад аюулгүй." }, { status: 500 });
}

/**
 * Unused uploads. GET shows what would happen (nothing changes). POST {"apply": true} does it:
 * files no museum names are set aside after 7 days and removed 30 days after that. Admin only.
 */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  try {
    return NextResponse.json({ dryRun: true, ...(await planMediaCleanup()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return stopped(err);
  }
}

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  const body = (await readJson(req, 1024).catch(() => ({}))) as { apply?: unknown };
  try {
    const plan = await planMediaCleanup();
    if (body?.apply !== true) return NextResponse.json({ dryRun: true, ...plan });
    if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });
    const { removed } = await applyMediaCleanup(plan, deleteObject);
    return NextResponse.json({ dryRun: false, setAside: plan.setAside.length, restored: plan.restore.length, removed: removed.length });
  } catch (err) {
    return stopped(err);
  }
}
