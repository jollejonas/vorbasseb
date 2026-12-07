import { prisma } from "@/lib/prisma";
import { pickupNotice } from "@/lib/pickup-notice";

type PickupOrder = { id: string; orderNumber: number | null; deliveryMethod: string };

export async function pickupNoticeHistory(orders: PickupOrder[]) {
  const subjects = new Map(orders.filter(o => o.deliveryMethod === "PICKUP" && o.orderNumber !== null)
    .map(o => [o.id, pickupNotice(o.orderNumber!).subject]));
  const notices = new Map<string, { label: string; sent: boolean; canSend: boolean; unavailable?: boolean }>();
  if (subjects.size) {
    try {
      const entries = await prisma.orderEmail.findMany({
        where: { orderId: { in: [...subjects.keys()] }, OR: [
          { kind: "PICKUP_NOTICE" }, { kind: "UPDATE", subject: { in: [...subjects.values()] } },
        ] },
        select: { orderId: true, kind: true, subject: true, status: true, createdAt: true, sentAt: true },
        orderBy: { createdAt: "desc" },
      });
      const format = new Intl.DateTimeFormat("da-DK", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Copenhagen" });
      for (const entry of entries) {
        if (entry.kind !== "PICKUP_NOTICE" && entry.subject !== subjects.get(entry.orderId)) continue;
        const old = notices.get(entry.orderId);
        const sent = entry.status === "ACCEPTED";
        const canSend = entry.status === "FAILED";
        if (old?.sent || (old && !sent && (!old.canSend || canSend))) continue;
        const text = sent ? "Afhentningsbesked sendt" : canSend ? "Afhentningsbesked afvist" : "Afhentningsbesked uafklaret";
        notices.set(entry.orderId, { sent, canSend, label: text + " · " + format.format(entry.sentAt ?? entry.createdAt) });
      }
    } catch {
      return () => ({ sent: false, canSend: false, unavailable: true, label: "Mailhistorik utilgængelig" });
    }
  }
  return (id: string) => notices.get(id) ?? { sent: false, canSend: true, label: "Ingen registreret afhentningsbesked" };
}
