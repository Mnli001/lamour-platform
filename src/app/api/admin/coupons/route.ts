import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { refuseCrossSite } from "@/lib/csrf";
import { BodyError, bodyErrorResponse, readJson } from "@/lib/http";
import { logError } from "@/lib/ops";
import {
  CouponError,
  createBatchCoupons,
  createCustomCoupon,
  deleteCoupon,
  listCoupons,
  setCouponDisabled,
} from "@/lib/supabase";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  try {
    const coupons = await listCoupons();
    return NextResponse.json({ ok: true, coupons }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    await logError("Admin coupons GET error:", err);
    return NextResponse.json({ error: "Купонуудыг ачаалж чадсангүй." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });

  try {
    const body = (await readJson(req, 16 * 1024).catch(e => {
      if (e instanceof BodyError && e.status === 413) throw e;
      return {};
    })) as Record<string, unknown>;

    const mode = body.mode;
    const discountPercent = Number(body.discountPercent);
    const expiresAt = typeof body.expiresAt === "string" && body.expiresAt.trim() ? body.expiresAt.trim() : null;
    const rawMaxUses = body.maxUses;
    const maxUses = rawMaxUses === null || rawMaxUses === "" || rawMaxUses === undefined ? null : Number(rawMaxUses);

    if (mode === "batch") {
      const count = Number(body.count);
      const created = await createBatchCoupons({
        discountPercent,
        count,
        maxUses: rawMaxUses === undefined ? 1 : maxUses,
        expiresAt,
      });
      return NextResponse.json({ ok: true, created });
    }

    if (mode === "custom") {
      const code = typeof body.code === "string" ? body.code : "";
      const created = await createCustomCoupon({
        code,
        discountPercent,
        maxUses,
        expiresAt,
      });
      return NextResponse.json({ ok: true, created: [created] });
    }

    return NextResponse.json({ error: "Тодорхойгүй горим." }, { status: 400 });
  } catch (err) {
    if (err instanceof CouponError) return NextResponse.json({ error: err.message }, { status: err.status });
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    await logError("Admin coupons POST error:", err);
    return NextResponse.json({ error: "Купон үүсгэхэд алдаа гарлаа." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });

  try {
    const body = (await readJson(req, 8 * 1024)) as { code?: unknown; disabled?: unknown };
    if (typeof body.code !== "string" || typeof body.disabled !== "boolean") {
      return NextResponse.json({ error: "Буруу хүсэлт." }, { status: 400 });
    }
    const updated = await setCouponDisabled(body.code, body.disabled);
    if (!updated) return NextResponse.json({ error: "Купон олдсонгүй." }, { status: 404 });
    return NextResponse.json({ ok: true, coupon: updated });
  } catch (err) {
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    await logError("Admin coupons PATCH error:", err);
    return NextResponse.json({ error: "Купон шинэчлэхэд алдаа гарлаа." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (!(await isAdmin())) return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });

  try {
    const body = (await readJson(req, 8 * 1024)) as { code?: unknown };
    if (typeof body.code !== "string" || !body.code.trim()) {
      return NextResponse.json({ error: "Код дутуу байна." }, { status: 400 });
    }
    const deleted = await deleteCoupon(body.code);
    if (!deleted) return NextResponse.json({ error: "Купон олдсонгүй." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    await logError("Admin coupons DELETE error:", err);
    return NextResponse.json({ error: "Купон устгахад алдаа гарлаа." }, { status: 500 });
  }
}
