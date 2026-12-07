export const orderSender = "vorbassebk@nemsport.dk";
export const orderReplyTo = "mathias@nemsport.dk";

export function pickupNotice(number: number) {
  return {
    subject: `Ordre #${number} er klar til afhentning i boldrummet`,
    message: `Hej!\n\nDin pakke fra Vorbasse Boldklub er klar. Du kan hente den i boldrummet i klubben. Dit ordrenummer er #${number}.\n\nVenlig hilsen\nVorbasse Boldklub`,
  };
}

export function eligibleForPickup(order: { deliveryMethod: string; status: string; refunded: boolean; groupOrderHoldUntil: Date | null }) {
  return order.deliveryMethod === "PICKUP" && !order.refunded &&
    ["PAID", "AWAITING_PICKUP", "PICKUP_READY"].includes(order.status) &&
    (!order.groupOrderHoldUntil || order.groupOrderHoldUntil.getTime() <= Date.now());
}
