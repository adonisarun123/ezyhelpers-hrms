import { AlertIcon, CheckIcon } from "./icons";

export function Flash({ error, ok }: { error?: string | string[]; ok?: string | string[] }) {
  const e = Array.isArray(error) ? error[0] : error;
  const o = Array.isArray(ok) ? ok[0] : ok;
  if (e)
    return (
      <div role="alert" className="mb-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" /> <span>{e}</span>
      </div>
    );
  if (o)
    return (
      <div role="status" className="mb-4 flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" /> <span>{o}</span>
      </div>
    );
  return null;
}
