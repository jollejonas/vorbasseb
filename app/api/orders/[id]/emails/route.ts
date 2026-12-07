import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { manualOrderEmailHtml, sendOrderEmail } from "@/lib/order-email";

import { eligibleForPickup, orderSender, pickupNotice } from "@/lib/pickup-notice";

const inputSchema = z.object({
  subject: z.string().trim().min(1).max(200).refine(s => !/[\r\n]/.test(s)),
  message: z.string().trim().min(1).max(10000),
  requestKey: z.string().uuid(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  // @ts-expect-error custom field
  if (session?.user?.role !== "ADMIN") return NextResponse.json({ error: "Ingen adgang" }, { status: 403 });
  const raw = await req.json().catch(() => null);
  const pickup = raw?.kind === "PICKUP_NOTICE";
  const input = inputSchema.safeParse(raw);
  if (!pickup && !input.success) return NextResponse.json({ error: "Udfyld et emne og en besked (maks. 10.000 tegn)." }, { status: 400 });
  const { id } = await params;
  const order = await prisma.order.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
  if (!order || order.orderNumber === null || order.status === "PENDING") return NextResponse.json({ error: "Ordren findes ikke." }, { status: 404 });
  const to = order.guestEmail || order.user?.email;
  if (!to || !z.string().email().safeParse(to).success) return NextResponse.json({ error: "Ordren mangler en gyldig e-mailadresse." }, { status: 400 });
  if (pickup && !eligibleForPickup(order)) return NextResponse.json({ error: "Ordren er ikke klar til en afhentningsbesked." }, { status: 409 });
  try {
    let subject: string, message: string, requestKey: string;
    if (pickup) {
      ({ subject, message } = pickupNotice(order.orderNumber));
      const attempts = await prisma.orderEmail.findMany({ where: { orderId: id, OR: [{ kind: "PICKUP_NOTICE" }, { subject }] }, select: { status: true } });
      const previous = attempts.find(entry => entry.status !== "FAILED");
      if (previous) return NextResponse.json({ status: previous.status, existing: true }, { status: previous.status === "ACCEPTED" ? 200 : 409 });
      requestKey = `pickup/${id}/${attempts.length}`;
    } else {
      ({ subject, message, requestKey } = input.data!);
    }
    const log = await sendOrderEmail({
      orderId: id, requestKey, kind: pickup ? "PICKUP_NOTICE" : "UPDATE", automatic: false,
      triggeredBy: [session?.user?.name, session?.user?.email].filter(Boolean).join(" · ") || "Administrator",
      from: orderSender, to, subject, html: manualOrderEmailHtml(message, order.orderNumber),
    });
    return NextResponse.json({ status: log.status }, { status: log.status === "ACCEPTED" ? 200 : 409 });
  } catch {
    return NextResponse.json({ error: "Afsendelsen kunne ikke bekræftes. Opdatér historikken, før du prøver igen." }, { status: 503 });
  }
}
