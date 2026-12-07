"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { orderReplyTo, orderSender, pickupNotice } from "@/lib/pickup-notice";

type Row = { id: string; number: number; name: string; email: string; notice: { label: string; canSend: boolean } };
export function BulkPickup({ rows }: { rows: Row[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const lock = useRef(false);
  const selectable = rows.filter(row => row.notice.canSend && !["Afsendt", "Allerede afsendt"].includes(results[row.id]));
  const targets = selectable.filter(row => selected.includes(row.id));
  async function send() {
    if (lock.current || !targets.length) return;
    lock.current = true;
    setBusy(true);
    try {
      for (const row of targets) {
        if (row !== targets[0]) await new Promise(resolve => setTimeout(resolve, 600));
        let label: string;
        try {
          const res = await fetch(`/api/orders/${row.id}/emails`, { method: "POST",
            headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "PICKUP_NOTICE" }) });
          const data = await res.json();
          if (res.ok && data.status === "ACCEPTED") {
            label = data.existing ? "Allerede afsendt" : "Afsendt";
            setSelected(ids => ids.filter(id => id !== row.id));
          } else label = data.error || (data.status === "FAILED" ? "Afvist – se mailhistorikken" : "Uafklaret – se mailhistorikken");
        } catch { label = "Uafklaret – kontrollér mailhistorikken"; }
        setResults(previous => ({ ...previous, [row.id]: label }));
      }
    } finally { lock.current = false; setBusy(false); router.refresh(); }
  }
  return <details className="my-4 rounded-lg border p-4">
    <summary className="cursor-pointer font-semibold">Send afhentningsbeskeder til flere ordrer</summary>
    <p className="my-3 text-sm">Vælg de pakker, der ligger klar i boldrummet. Hver kunde får en separat mail med sit ordrenummer.</p>
    <fieldset disabled={busy}>
      <label className="block font-medium"><input type="checkbox" checked={selectable.length > 0 && targets.length === selectable.length}
        onChange={e => setSelected(e.target.checked ? selectable.map(row => row.id) : [])} /> Vælg alle viste afhentningsordrer ({selectable.length})</label>
      <div className="my-3 max-h-80 overflow-y-auto">{rows.map(row => <label key={row.id} className="block border-t py-2 text-sm">
        <input type="checkbox" disabled={!selectable.includes(row)} checked={targets.includes(row)} onChange={e => setSelected(ids => e.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} />
        {" "}#{row.number} · {row.name} · {row.email} <strong>{results[row.id] || row.notice.label}</strong>
      </label>)}</div>
    </fieldset>
    {targets.length > 0 && <div className="mb-3 rounded bg-gray-50 p-3 text-sm"><p>Fra: {orderSender} · Svar til: {orderReplyTo}</p>
      <p className="mt-2 font-semibold">{pickupNotice(targets[0].number).subject}</p>
      <p className="whitespace-pre-line">{pickupNotice(targets[0].number).message}</p></div>}
    <button type="button" disabled={busy || !targets.length} onClick={send} className="rounded-lg bg-secondary px-4 py-2 text-white disabled:opacity-50">
      {busy ? "Sender – hold siden åben…" : `Send afhentningsbesked til ${targets.length} ordrer`}</button>
  </details>;
}
