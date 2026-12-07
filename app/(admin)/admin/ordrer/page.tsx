import { pickupNoticeHistory } from "@/lib/pickup-notice-history";
import { BulkPickup } from "@/components/admin/BulkPickup";
import { eligibleForPickup } from "@/lib/pickup-notice";
import OrderSlipsPdf from "@/components/admin/OrderSlipsPdf";
import { activeOrdersWhere } from "@/lib/active-orders";
import { ReconcileOrder } from "@/components/admin/ReconcileOrder";
import { BookkeepingExport } from "@/components/admin/BookkeepingExport";
import { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatPrice } from "@/lib/utils";
import { AdminOrderActions } from "@/components/admin/AdminOrderActions";
import { OrderFilters } from "@/components/admin/OrderFilters";
import type { Prisma } from "@prisma/client";

export const metadata: Metadata = { title: "Ordrer – Admin" };



type Props = {
  searchParams: Promise<{ status?: string; levering?: string; q?: string }>;
};

export default async function AdminOrdrerPage({ searchParams }: Props) {
  const session = await auth();
  // @ts-expect-error custom field
  if (session?.user?.role !== "ADMIN") redirect("/");

  const { status, levering, q } = await searchParams;

  const where: Prisma.OrderWhereInput = { orderNumber: { not: null }, NOT: { status: "PENDING" } };

  if (status === "active") {
    Object.assign(where, activeOrdersWhere);
  } else if (status) {
    where.status = status as Prisma.EnumOrderStatusFilter;
  }

  const missingNotice = levering === "mangler-besked";
  if (missingNotice) {
    where.deliveryMethod = "PICKUP";
  } else if (levering === "SHIPPING" || levering === "PICKUP") {
    where.deliveryMethod = levering;
  }

  if (q) {
    where.OR = [
      { customerName: { contains: q, mode: "insensitive" } },
      { guestEmail: { contains: q, mode: "insensitive" } },
    ];
  }

  const matchingOrders = await prisma.order.findMany({
    where,
    include: {
      items: {
        include: { sku: { include: { product: true } } },
      },
      shippingAddress: true,
      user: { select: { name: true, email: true, customerNumber: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const candidates = missingNotice ? matchingOrders.filter(eligibleForPickup) : matchingOrders;
  const noticeFor = await pickupNoticeHistory(candidates);
  const orders = missingNotice ? candidates.filter(order => noticeFor(order.id).canSend) : candidates;
  const historyUnavailable = missingNotice && candidates.length > 0 && noticeFor(candidates[0].id).unavailable;
  type OrderWithItems = (typeof orders)[number];

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      <div className="flex flex-wrap items-center gap-4 mb-8">
        <a href="/admin" className="text-sm text-gray-500 hover:text-secondary">
          ← Admin
        </a>
        <h1 className="text-3xl font-bold">Ordrer</h1>
        <OrderSlipsPdf />
        <a href="/api/admin/aktive-ordrer" download className="ml-auto rounded-lg border px-4 py-2 text-sm font-semibold">Eksportér alle aktive ordrer (CSV)</a>
        <Link href="/admin/ordrer/bestillingsliste" className=" rounded-lg bg-secondary px-4 py-2 text-sm font-semibold text-white">Samlet bestillingsliste / eksport</Link>
      </div>

      <ReconcileOrder />
      <BookkeepingExport />

      <Suspense>
        <OrderFilters total={orders.length} />
      </Suspense>

      <BulkPickup key={JSON.stringify([q, status, levering])} rows={orders.filter(eligibleForPickup).flatMap(order => {
        const email = order.guestEmail || order.user?.email;
        return email ? [{ id: order.id, number: order.orderNumber!, notice: noticeFor(order.id), name: order.customerName || order.user?.name || "", email }] : [];
      })} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-gray-500">
              <th className="pb-3 pr-4 font-medium">Ordrenr.</th>
              <th className="pb-3 pr-4 font-medium">Dato</th>
              <th className="pb-3 pr-4 font-medium">Kunde</th>
              <th className="pb-3 pr-4 font-medium">Produkter</th>
              <th className="pb-3 pr-4 font-medium">Total</th>
              <th className="pb-3 pr-4 font-medium">Status / Handling</th>
              <th className="pb-3 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-gray-400 italic">
                  {historyUnavailable ? "Mailhistorikken er utilgængelig. Prøv igen for at se, hvem der mangler besked." : "Ingen ordrer matcher de valgte filtre"}
                </td>
              </tr>
            ) : (
              orders.map((order: OrderWithItems) => (
                <tr key={order.id}>
                  <td className="py-4 pr-4 font-mono text-sm text-gray-500 whitespace-nowrap">
                    #{order.orderNumber}
                    {order.groupOrderHoldUntil && (
                      <span
                        className={`ml-1 text-xs font-semibold px-1.5 py-0.5 rounded ${new Date(order.groupOrderHoldUntil) > new Date() ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"}`}
                        title={`Samlebestilling — hold til: ${new Intl.DateTimeFormat("da-DK", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Copenhagen" }).format(new Date(order.groupOrderHoldUntil))}`}
                      >
                        {new Date(order.groupOrderHoldUntil) > new Date() ? "⏳ Hold" : "✓ Klar"}
                      </span>
                    )}
                  </td>
                  <td className="py-4 pr-4 text-gray-500 whitespace-nowrap">
                    {new Intl.DateTimeFormat("da-DK").format(new Date(order.createdAt))}
                  </td>
                  <td className="py-4 pr-4">
                    <p className="font-medium">{order.customerName ?? order.user?.name ?? "–"}</p>
                    <p className="text-xs text-gray-400">{order.guestEmail || order.user?.email || ""}</p>
                    {order.deliveryMethod === "PICKUP" && <p className={noticeFor(order.id).sent
                      ? "mt-1 text-xs font-semibold text-green-700" : "mt-1 text-xs text-gray-600"}>
                      {noticeFor(order.id).label}
                    </p>}
                  </td>
                  <td className="py-4 pr-4">
                    <ul className="space-y-0.5">
                      {order.items.map((item) => (
                        <li key={item.id} className="text-gray-600">
                          {item.quantity}× {item.sku?.product.name ?? "–"} ({item.sku?.size ?? "–"})
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="py-4 pr-4 font-medium">
                    {formatPrice(order.total)}
                  </td>
                  <td className="py-4 pr-4">
                    <AdminOrderActions
                      orderId={order.id}
                      initialStatus={order.status}
                      initialTrackingNumber={order.trackingNumber}
                      initialRefunded={order.refunded}
                      deliveryMethod={order.deliveryMethod}
                    />
                  </td>
                  <td className="py-4 text-right whitespace-nowrap">
                    <Link
                      href={`/admin/ordrer/${order.id}`}
                      className="text-secondary text-xs hover:underline"
                    >
                      Se detaljer →
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
