import type { Balance } from "@/lib/leave";
import { num1 } from "@/lib/format";

export function BalanceCards({ list }: { list: Balance[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {list.map((b) => (
        <div key={b.type.id} className="card p-4">
          <div className="text-xs text-slate-500">{b.type.name}</div>
          <div className="mt-1 text-xl font-semibold">{b.remaining === null ? "—" : num1(b.remaining)}</div>
          <div className="text-xs text-slate-500">
            {b.remaining === null ? `${num1(b.used)} taken, no yearly limit` : `left of ${num1(b.quota)} · ${num1(b.used)} taken${b.pending ? `, ${num1(b.pending)} pending` : ""}`}
          </div>
        </div>
      ))}
    </div>
  );
}
