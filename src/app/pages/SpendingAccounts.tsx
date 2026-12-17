import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Search, ExternalLink, FileText, AlertTriangle } from "lucide-react";
import { SiteHeader } from "../components/SiteHeader";
import {
  SPEND_ITEMS, CATEGORY_ORDER, KEY_NUMBERS, EDITION, CHECKED_ON,
  type SpendItem, type Eligibility, type SpendCategory,
} from "../../lib/spendingAccounts";

/**
 * "What can I pay for with my HSA or FSA?" A searchable list built only from the IRS's own
 * publications (see src/lib/spendingAccounts.ts: every item names its source section).
 *
 * Honesty rules for this page:
 *  - It says what the IRS rules allow. It never says a plan "will" pay: an FSA plan's own
 *    rules decide, and Pub. 502 says its list "doesn't include all possible medical expenses".
 *  - HSA and FSA are shown separately, because they differ (long-term care above all).
 *  - It is general information, not tax or legal advice.
 */

const ELIG: Record<Eligibility, { label: string; cls: string }> = {
  yes:        { label: "Eligible",          cls: "bg-green-50 text-green-800 border-green-200" },
  conditions: { label: "With conditions",   cls: "bg-amber-50 text-amber-900 border-amber-200" },
  partial:    { label: "Only part counts",  cls: "bg-amber-50 text-amber-900 border-amber-200" },
  no:         { label: "Not eligible",      cls: "bg-red-50 text-red-800 border-red-200" },
};

type Filter = "all" | "yes" | "conditions" | "no" | "doctor";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "yes", label: "Eligible" },
  { id: "conditions", label: "With conditions" },
  { id: "doctor", label: "Needs a doctor's note" },
  { id: "no", label: "Not eligible" },
];

function matches(item: SpendItem, q: string, filter: Filter): boolean {
  if (filter === "doctor" && !item.doctorNote) return false;
  if (filter === "yes" && !(item.hsa === "yes" && item.fsa === "yes")) return false;
  if (filter === "conditions" && !["conditions", "partial"].some(s => item.hsa === s || item.fsa === s)) return false;
  if (filter === "no" && !(item.hsa === "no" || item.fsa === "no")) return false;
  if (!q) return true;
  const hay = [item.name, item.summary, item.condition ?? "", ...(item.also ?? [])].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

function Badge({ who, value }: { who: "HSA" | "FSA"; value: Eligibility }) {
  const e = ELIG[value];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${e.cls}`}>
      <span className="font-semibold">{who}</span>
      <span>{e.label}</span>
    </span>
  );
}

function ItemCard({ item }: { item: SpendItem }) {
  const differ = item.hsa !== item.fsa;
  return (
    <article className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-gray-900">{item.name}</h3>
        <div className="flex flex-wrap gap-2">
          <Badge who="HSA" value={item.hsa} />
          <Badge who="FSA" value={item.fsa} />
        </div>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-gray-700">{item.summary}</p>
      {item.condition && (
        <p className="mt-2 text-sm leading-relaxed text-gray-700">
          <span className="font-semibold text-gray-900">What has to be true: </span>{item.condition}
        </p>
      )}
      {item.doctorNote && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 bg-blue-50 rounded px-2 py-1">
          <FileText className="size-3.5" /> The IRS conditions include a doctor's recommendation, diagnosis or statement
        </p>
      )}
      {item.watch && (
        <p className="mt-2 flex gap-2 text-sm leading-relaxed text-gray-700">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span>{item.watch}</span>
        </p>
      )}
      {differ && !item.watch && (
        <p className="mt-2 text-xs text-gray-500">The HSA and the FSA are treated differently here.</p>
      )}
      <p className="mt-3 text-xs text-gray-500">
        Source: IRS Publication {item.source.pub}, {item.source.section}
      </p>
    </article>
  );
}

export function SpendingAccounts() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [cat, setCat] = useState<SpendCategory | "All">("All");

  const results = useMemo(
    () => SPEND_ITEMS.filter(i => matches(i, q.trim(), filter) && (cat === "All" || i.category === cat)),
    [q, filter, cat],
  );
  const grouped = useMemo(
    () => CATEGORY_ORDER.map(c => ({ c, items: results.filter(i => i.category === c) })).filter(g => g.items.length),
    [results],
  );

  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />

      <section className="bg-[#0f1f3d] text-white py-14">
        <div className="container mx-auto px-6">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="text-4xl md:text-5xl font-bold mb-4">What can I pay for with my HSA or FSA?</h1>
            <p className="text-lg text-blue-100">
              Home care, equipment, treatment, medicines and more, straight from the IRS's own rules, with the
              section each answer comes from.
            </p>
          </div>
        </div>
      </section>

      <section className="py-10 bg-gray-50 border-b border-gray-200">
        <div className="container mx-auto px-6">
          <div className="max-w-5xl mx-auto grid gap-4 md:grid-cols-3">
            <div className="rounded-xl bg-white border border-gray-200 p-5">
              <h2 className="font-semibold text-gray-900 mb-1">What these answers are</h2>
              <p className="text-sm text-gray-700 leading-relaxed">
                What the IRS says counts as medical care. We checked every line against {EDITION}, on {CHECKED_ON}.
                This is general information, not tax or legal advice.
              </p>
            </div>
            <div className="rounded-xl bg-white border border-gray-200 p-5">
              <h2 className="font-semibold text-gray-900 mb-1">Your plan has the last word</h2>
              <p className="text-sm text-gray-700 leading-relaxed">
                A health FSA pays for what its plan specifies, and it can ask you for an independent statement that
                the expense happened and what it cost. An HSA has no approval step, but money spent on something that
                does not qualify is taxed as income, plus an extra 20% unless you are 65 or older, disabled, or the account has passed to an heir after death.
              </p>
            </div>
            <div className="rounded-xl bg-white border border-gray-200 p-5">
              <h2 className="font-semibold text-gray-900 mb-1">The IRS list is not complete</h2>
              <p className="text-sm text-gray-700 leading-relaxed">
                The IRS says its list "doesn't include all possible medical expenses." If something is not here, that does
                not mean no. The test is whether it is mainly to prevent or treat a disease or disability, not just
                good for your general health. Ask your plan administrator.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="py-10">
        <div className="container mx-auto px-6">
          <div className="max-w-5xl mx-auto">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-gray-500" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Try &quot;grab bars&quot;, &quot;home aide&quot;, &quot;hearing aid&quot;, &quot;glasses&quot;…"
                aria-label="Search what an HSA or FSA can pay for"
                className="w-full rounded-lg border border-gray-300 bg-white py-3 pl-12 pr-4 text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by result">
              {FILTERS.map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={`rounded-full border px-3 py-1.5 text-sm ${filter === f.id
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-white border-gray-300 text-gray-700 hover:border-blue-400"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filter by topic">
              {(["All", ...CATEGORY_ORDER] as const).map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCat(c)}
                  aria-pressed={cat === c}
                  className={`rounded-full border px-3 py-1 text-xs ${cat === c
                    ? "bg-gray-900 border-gray-900 text-white"
                    : "bg-white border-gray-300 text-gray-600 hover:border-gray-500"}`}
                >
                  {c === "All" ? "All topics" : c}
                </button>
              ))}
            </div>

            <p className="mt-4 text-sm text-gray-600" aria-live="polite">
              {results.length} {results.length === 1 ? "item" : "items"}
            </p>

            {grouped.length === 0 && (
              <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-6 text-gray-700">
                <p className="font-semibold text-gray-900">Nothing here matches that.</p>
                <p className="mt-1 text-sm leading-relaxed">
                  That does not mean it is not covered. The IRS list is not complete. Ask whether the item is mainly to
                  prevent or treat a disease or disability, and check with your plan administrator before you pay.
                </p>
              </div>
            )}

            <div className="mt-6 space-y-10">
              {grouped.map(g => (
                <div key={g.c}>
                  <h2 className="mb-3 text-xl font-bold text-gray-900">{g.c}</h2>
                  <div className="grid gap-4 md:grid-cols-2">
                    {g.items.map(i => <ItemCard key={i.id} item={i} />)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 bg-gray-50 border-t border-gray-200">
        <div className="container mx-auto px-6">
          <div className="max-w-5xl mx-auto">
            <h2 className="text-xl font-bold text-gray-900 mb-1">Key numbers</h2>
            <p className="text-sm text-gray-600 mb-4">
              From the 2025 IRS publications. Limits change every year, and your plan can set lower ones, so check the
              current year with your plan.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {KEY_NUMBERS.map(k => (
                <div key={k.label} className="rounded-lg border border-gray-200 bg-white p-4">
                  <p className="text-xs text-gray-500">{k.label}</p>
                  <p className="text-lg font-semibold text-gray-900 tabular-nums">{k.value}</p>
                  <p className="text-sm text-gray-700">{k.note}</p>
                  <p className="mt-1 text-xs text-gray-500">{k.source}</p>
                </div>
              ))}
            </div>

            <h2 className="mt-10 text-xl font-bold text-gray-900 mb-2">Read the IRS pages yourself</h2>
            <ul className="space-y-2 text-sm text-blue-700">
              <li>
                <a className="inline-flex items-center gap-1 hover:underline" href="https://www.irs.gov/publications/p502" target="_blank" rel="noopener noreferrer">
                  IRS Publication 502, Medical and Dental Expenses <ExternalLink className="size-3.5" />
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-1 hover:underline" href="https://www.irs.gov/publications/p969" target="_blank" rel="noopener noreferrer">
                  IRS Publication 969, Health Savings Accounts and Other Tax-Favored Health Plans <ExternalLink className="size-3.5" />
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-1 hover:underline" href="https://www.irs.gov/newsroom/irs-outlines-changes-to-health-care-spending-available-under-cares-act" target="_blank" rel="noopener noreferrer">
                  IRS news release on over-the-counter medicine for HSAs and FSAs (IR-2020-122) <ExternalLink className="size-3.5" />
                </a>
              </li>
            </ul>

            <div className="mt-10 rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm text-gray-800">
              <p className="font-semibold text-gray-900">Planning to pay for care?</p>
              <p className="mt-1 leading-relaxed">
                Starkwell shows the prices insurers have negotiated with Utah providers, so you can see what a service
                tends to cost before you spend your HSA or FSA money.
              </p>
              <button
                type="button"
                onClick={() => navigate("/prices")}
                className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
              >
                Compare prices
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
