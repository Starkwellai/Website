import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Badge } from "../components/ui/badge";
import { Checkbox } from "../components/ui/checkbox";
import { Skeleton } from "../components/ui/skeleton";
import { Textarea } from "../components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "../components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "../components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { Search, MapPin, Info, AlertTriangle, ArrowLeft, Star, Scale, X, ShieldCheck, ClipboardList, ExternalLink, Bookmark, LocateFixed, PiggyBank, Building2 } from "lucide-react";
import { ProviderMap, type MapPoint } from "../components/ProviderMap";
import { GlossaryTerm } from "../components/GlossaryTerm";
import { AppointmentRequestsNotLive } from "../components/AppointmentRequestsNotLive";
import {
  searchServicesWithToken, aiSearchServices, getFacilities, getProviders, listCategories, listPlans,
  getCashPrices, getFacilityQuality, getFacilityReviews, submitFacilityReview,
  getPublicListing, requestAppointment,
  formatPrice, isPreciseLocation, facilityLabel, googleMapsSearchUrl, isHSA,
  EVIDENCE_LABEL, SORT_LABEL,
  type Service, type Facility, type ProviderPrice, type Evidence,
  type Category, type ProviderSort, type Plan, type CashPrice, type QualityMeasure,
  type FacilityReviews, type PublicListingClaim,
} from "../../lib/starkwell";
import {
  getSavedServices, getSavedFacilities, toggleSavedService, toggleSavedFacility,
} from "../../lib/savedItems";
import { PracticeDetails } from "../components/PracticeDetails";
import { SiteHeader } from "../components/SiteHeader";

/** HCAHPS publishes a derived "_STAR_RATING" for these same questions, but
 *  in this dataset every one of them is null for all 48 facilities that
 *  otherwise have data (checked directly — 0 of 48 populated) — a real gap
 *  in what CMS computed for this reporting cycle, not a suppression per
 *  facility. These "% who said Always / Yes / 9-10" fields are the ones
 *  that are actually populated (40-44 of 48), so they're what the dialog
 *  shows — real HCAHPS numbers, just not converted to a 1-5 star scale. */
// Hand-picked, not algorithmically derived (e.g. "most billed") — the goal
// is broad, recognizable starting points for someone who doesn't know
// medical terminology, so every one needs to be a real display_name that's
// verified to return results, not just whatever has the highest volume.
const POPULAR_SEARCHES = [
  "Annual physical / wellness exam",
  "MRI - knee",
  "Urgent care visit",
  "Screening colonoscopy",
  "Screening mammogram",
  "Physical therapy session",
  "Therapist",
  "Chest X-ray",
  "EKG (electrocardiogram)",
];

const PATIENT_EXPERIENCE_MEASURES = new Set([
  "H_HSP_RATING_9_10", "H_RECMND_DY", "H_CLEAN_HSP_A_P", "H_QUIET_HSP_A_P",
  "H_COMP_1_A_P", "H_COMP_2_A_P", "H_COMP_6_Y_P",
  "H_NURSE_RESPECT_A_P", "H_DOCTOR_RESPECT_A_P",
]);
const PATIENT_EXPERIENCE_LABELS: Record<string, string> = {
  H_HSP_RATING_9_10: "Rated the hospital 9 or 10 out of 10",
  H_RECMND_DY: "Would definitely recommend this hospital",
  H_CLEAN_HSP_A_P: "Room and bathroom always clean",
  H_QUIET_HSP_A_P: "Always quiet around their room at night",
  H_COMP_1_A_P: "Nurses always communicated well",
  H_COMP_2_A_P: "Doctors always communicated well",
  H_COMP_6_Y_P: "Given clear info about recovery at home",
  H_NURSE_RESPECT_A_P: "Nurses always treated them with respect",
  H_DOCTOR_RESPECT_A_P: "Doctors always treated them with respect",
};

/**
 * low_price/high_price are the 5th/95th percentile — the "typical price
 * range" shown by default, so a $0.01 blanket-contract placeholder rate
 * doesn't set the headline range everyone sees first. low_price_full/
 * high_price_full are the true min/max of the same group. This is never
 * hidden, just not the headline — see the comment on services() in
 * api/serving_api.py for the full reasoning.
 *
 * Unconditional, not "only when unusual" — checked directly against live
 * data and this affects essentially every service (200 of 200 sampled),
 * because blanket-contract placeholder rates are a routine feature of how
 * insurers publish TiC files, not a rare data error. A threshold that only
 * showed this "when it matters" would in practice always show it, while
 * implying its absence meant a clean range — false for ~100% of cards.
 */
function fullRangeNote(
  lowFull: number | null | undefined, highFull: number | null | undefined,
): string | null {
  if (lowFull == null || highFull == null) return null;
  // formatPrice rounds to whole dollars, which turns the exact $0.01
  // blanket-contract placeholder this note exists to explain into a
  // confusing "$0" — show cents below $1 so the number stays legible.
  const fmt = (n: number) => n < 1 ? `$${n.toFixed(2)}` : formatPrice(n);
  return `Full range, including rates far outside typical pricing: ${fmt(lowFull)}–${fmt(highFull)}. `
    + "Insurers' published files routinely include placeholder rates from blanket "
    + "network contracts (e.g. $0.01 for a service a provider never performs) — "
    + "excluded from the typical range above, never erased from the data.";
}

/** A `title` attribute never opens on tap — there is no hover state on a
 *  touch screen — so a plain span left this note completely unreachable on
 *  mobile. Popover opens on click/tap on every input type. The trigger sits
 *  inside a card that is itself a button (whole-card select), so this stops
 *  propagation to avoid double-firing the card's own onClick, and pads out
 *  the 12px icon to a real tap target without disturbing the inline text. */
function FullRangeInfo({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); e.currentTarget.click(); }
          }}
          aria-label="Full price range, including outlier rates"
          className="inline-flex items-center justify-center ml-1 p-2 align-middle text-gray-500 hover:text-gray-600 cursor-pointer"
        >
          <Info className="h-3 w-3" />
        </span>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 text-sm text-gray-700"
        onClick={e => e.stopPropagation()}
      >
        {note}
      </PopoverContent>
    </Popover>
  );
}

/** Same visible "hover/tap for more" affordance as FullRangeInfo, for any
 *  other jargon term on a result card. A `title` attribute alone (the
 *  previous approach for the evidence badge) is real but easy to miss —
 *  there's no visual cue it's there, and it doesn't work on touch at all. */
function TermInfo({ text }: { text: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); e.currentTarget.click(); }
          }}
          aria-label="What this means"
          className="inline-flex items-center justify-center ml-1 p-2 align-middle text-gray-500 hover:text-gray-600 cursor-pointer"
        >
          <Info className="h-3 w-3" />
        </span>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 text-sm text-gray-700"
        onClick={e => e.stopPropagation()}
      >
        {text}
      </PopoverContent>
    </Popover>
  );
}

/** Placeholder cards shown while a layer's data is in flight, so the page
 *  never goes blank between "clicked" and "results appeared". */
function ResultCardSkeleton() {
  return (
    <Card className="bg-white">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <div className="shrink-0 space-y-2">
            <Skeleton className="h-4 w-14" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
        <Skeleton className="mt-3 h-3 w-2/3" />
      </CardContent>
    </Card>
  );
}

/**
 * Procedure-first price search, in three layers:
 *
 *   procedure  ->  place  ->  individual provider
 *
 * The middle layer groups by STREET ADDRESS, not by organisation NPI. Insurers
 * contract with individual physicians, so organisation NPIs hold only 1.8% of
 * like-for-like knee-MRI providers; grouping on them would throw away 98% of
 * the data. Address grouping keeps all of it and reconstructs the real
 * campuses — 496 providers at 50 N MEDICAL DR is University of Utah Hospital.
 *
 * A place is NAMED only on an exact match against the CMS facility list.
 * Otherwise it shows its address. Guessing the name from whichever organisation
 * happens to be registered at the address labels Utah Valley Hospital
 * "Kirk W Leininger" — see lib/starkwell.ts.
 *
 * Ordering is the server's. Never re-sort by price in this file.
 */

const EVIDENCE_STYLE: Record<Evidence, string> = {
  performed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  peer: "bg-blue-50 text-blue-700 border-blue-200",
  peer_family: "bg-slate-50 text-slate-600 border-slate-200",
  unknown: "bg-amber-50 text-amber-700 border-amber-200",
};

// Short badge text, so the card reads in a glance instead of competing with
// the price for attention. The full EVIDENCE_LABEL sentence isn't dropped —
// it's still there, in the badge's title attribute (hover/long-press) — this
// is a faster read of the same honest claim, not a softer one.
const EVIDENCE_SHORT: Record<Evidence, string> = {
  performed: "Confirmed",
  peer: "Likely performs this",
  peer_family: "Possibly performs this",
  unknown: "Unconfirmed",
};

type CompareKind = "facility" | "provider";

export function PriceSearch() {
  const navigate = useNavigate();
  // ?q= lets the home page hand its search straight through, and makes a
  // result page linkable — which matters before anything is indexed, since
  // URLs are expensive to change once crawled.
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") || "");
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // Lets Home's "Browse by care type" tiles (and any other future link) land
  // pre-filtered — query and city already worked this way, category quietly
  // didn't, which is why the tiles never actually did anything once clicked.
  const [category, setCategory] = useState(params.get("category") || "all");
  // Home's "Specialist" and "Elective Surgery" tiles don't map to one real
  // category — they land here via ?categories= (matches any) or ?keys=
  // (a hand-curated service_key list) instead. Cleared whenever the sidebar
  // Category dropdown is used directly, since "show me exactly Dental" and
  // "show me any of these 8 specialties" can otherwise contradict each other
  // and silently zero out the results.
  const [browseCategories, setBrowseCategories] = useState(
    (params.get("categories") || "").split(",").map(s => s.trim()).filter(Boolean),
  );
  const [browseKeys, setBrowseKeys] = useState(
    (params.get("keys") || "").split(",").map(s => s.trim()).filter(Boolean),
  );
  const [selected, setSelected] = useState<Service | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [facility, setFacility] = useState<Facility | null>(null);
  const [providers, setProviders] = useState<ProviderPrice[]>([]);
  const [city, setCity] = useState(params.get("city") || "");
  const [namedOnly, setNamedOnly] = useState(false);

  // Distance. Opt-in only — the browser's own permission prompt is the only
  // place a patient's location is asked for, never fetched silently. A
  // denial falls back to exactly the provider-count ordering this page
  // already had.
  const [nearLoc, setNearLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locStatus, setLocStatus] = useState<"idle" | "loading" | "denied">("idle");
  // Browsers only expose geolocation on secure origins (https or localhost).
  // On a plain-http page the request is refused before any prompt, which this
  // page would then report as "Location wasn't shared" — blaming a user who
  // was never asked. Hide the control instead; it appears on its own once the
  // site is served over https.
  const canLocate = typeof window !== "undefined" && window.isSecureContext && "geolocation" in navigator;

  function shareLocation() {
    setLocStatus("loading");
    navigator.geolocation.getCurrentPosition(
      pos => {
        setNearLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocStatus("idle");
      },
      () => setLocStatus("denied"),
      { timeout: 10000 },
    );
  }
  const [trustedOnly, setTrustedOnly] = useState(false);
  const [comparableOnly, setComparableOnly] = useState(true);
  const [sort, setSort] = useState<ProviderSort>("recommended");
  // Facilities arrive ordered by provider count, not price — the spread is
  // usually the whole point of looking, so this needs the same sort control
  // the provider list already has. Client-side: the facility list is at most
  // 25 rows, already fully fetched, and re-querying the server for a re-sort
  // of data already in hand would just add a round trip.
  const [facilitySort, setFacilitySort] = useState<ProviderSort>("recommended");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Saved procedures/locations — localStorage-only, no account needed. See
  // src/lib/savedItems.ts for why this stays client-side. Sets, not the raw
  // records, since these views only need fast "is this one saved?" lookups;
  // savedItems.ts is the source of truth for the actual saved records.
  const [savedServiceKeys, setSavedServiceKeys] = useState<Set<string>>(new Set());
  const [savedFacilityKeys, setSavedFacilityKeys] = useState<Set<string>>(new Set());
  useEffect(() => {
    setSavedServiceKeys(new Set(getSavedServices().map(s => s.service_key)));
    setSavedFacilityKeys(new Set(getSavedFacilities().map(f => f.facility_key)));
  }, []);

  function handleToggleSavedService(s: Service) {
    const nowSaved = toggleSavedService(
      { service_key: s.service_key, display_name: s.display_name, category: s.category },
    );
    setSavedServiceKeys(prev => {
      const next = new Set(prev);
      if (nowSaved) next.add(s.service_key); else next.delete(s.service_key);
      return next;
    });
  }

  function handleToggleSavedFacility(f: Facility) {
    const nowSaved = toggleSavedFacility(
      { facility_key: f.facility_key, label: facilityLabel(f), address: f.address, city: f.city },
    );
    setSavedFacilityKeys(prev => {
      const next = new Set(prev);
      if (nowSaved) next.add(f.facility_key); else next.delete(f.facility_key);
      return next;
    });
  }

  // Fallback for when a normal keyword search (above) comes back with zero
  // matches — lets the user describe their situation in plain language
  // instead of the procedure's medical name. Reset whenever a fresh keyword
  // search runs (see runSearch below), so switching queries doesn't leave a
  // stale AI attempt on screen.
  const [aiQuery, setAiQuery] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiTried, setAiTried] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  // Proof-of-a-real-search token for the AI fallback (see runSearch/
  // runAiSearch below and searchServicesWithToken in src/lib/starkwell.ts) —
  // only ever set when a real keyword search just returned zero results.
  const [searchToken, setSearchToken] = useState<string | null>(null);

  // Compare tray. Scoped to one layer at a time — comparing a hospital
  // against an individual physician isn't a like-for-like question, so
  // facilities and providers get separate, small (max 3) selections rather
  // than one mixed list.
  const [compareFacilities, setCompareFacilities] = useState<Facility[]>([]);
  const [compareProviders, setCompareProviders] = useState<ProviderPrice[]>([]);
  const MAX_COMPARE = 3;

  // Insurance. Selecting a plan turns "what does this cost" into "what do I
  // pay" — the network's own rate, run through this plan's deductible and cost
  // sharing. Deductible-remaining is asked rather than assumed: it lives in the
  // insurer's claims system and no public source has it.
  const [plans, setPlans] = useState<Plan[]>([]);
  // Carrier is chosen first, then plan — 158 plans in one flat list made it
  // impossible to find your own plan without already knowing its exact name.
  const [issuer, setIssuer] = useState<string>("");
  const [planId, setPlanId] = useState<string>("");
  const [dedLeft, setDedLeft] = useState<string>("");

  const issuers = useMemo(
    () => Array.from(new Set(plans.map(p => p.issuer))).sort(),
    [plans]);
  const plansForIssuer = useMemo(
    () => plans.filter(p => p.issuer === issuer)
      .sort((a, b) => a.plan_name.localeCompare(b.plan_name)),
    [plans, issuer]);
  const plan = useMemo(
    () => plans.find(p => p.plan_id === planId) ?? null, [plans, planId]);

  // Hospital cash prices for the chosen service, keyed by address so a facility
  // card can show "or $X cash". Only ~22 Utah hospitals publish these, so most
  // cards will have none — absence is normal, not a failure.
  const [cash, setCash] = useState<Map<string, CashPrice>>(new Map());

  // Quality & Safety dialog. Facility rather than facility_id, so the modal
  // can show the name/address it's for while the fetch is still in flight.
  const [qualityFacility, setQualityFacility] = useState<Facility | null>(null);
  const [qualityMeasures, setQualityMeasures] = useState<QualityMeasure[]>([]);
  const [qualityLoading, setQualityLoading] = useState(false);

  useEffect(() => {
    if (!qualityFacility?.facility_id) return;
    let cancelled = false;
    setQualityLoading(true);
    getFacilityQuality(qualityFacility.facility_id)
      .then(rows => { if (!cancelled) setQualityMeasures(rows); })
      .finally(() => { if (!cancelled) setQualityLoading(false); });
    return () => { cancelled = true; };
  }, [qualityFacility]);

  // Reviews for the single selected facility (Layer 3 — see `facility`
  // above). Refetched after a successful submit so the visitor sees their
  // own review appear immediately, not just on next page load.
  const [reviews, setReviews] = useState<FacilityReviews | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewName, setReviewName] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  function loadReviews(facilityKey: string) {
    setReviewsLoading(true);
    getFacilityReviews(facilityKey)
      .then(setReviews)
      .catch(() => setReviews(null))
      .finally(() => setReviewsLoading(false));
  }

  useEffect(() => {
    setShowReviewForm(false); setReviewSubmitted(false); setReviewError(null);
    setReviewRating(0); setReviewComment(""); setReviewName("");
    if (!facility?.facility_key) { setReviews(null); return; }
    loadReviews(facility.facility_key);
  }, [facility]);

  // A provider who claimed this location — see ProviderListingsCard.tsx and
  // /api/facilities/{facility_key}/listing. Public, no auth; most facilities
  // will have none, since claiming is opt-in.
  const [listingClaims, setListingClaims] = useState<PublicListingClaim[]>([]);
  // Off on the server until claims are verified and the site is https — see
  // AppointmentRequestsNotLive. Defaults to off so a failed fetch never offers
  // a form the server would refuse.
  const [appointmentsEnabled, setAppointmentsEnabled] = useState(false);

  useEffect(() => {
    if (!facility?.facility_key) { setListingClaims([]); setAppointmentsEnabled(false); return; }
    let cancelled = false;
    getPublicListing(facility.facility_key)
      .then(l => { if (!cancelled) { setListingClaims(l.claims); setAppointmentsEnabled(l.appointmentRequestsEnabled); } })
      .catch(() => { if (!cancelled) { setListingClaims([]); setAppointmentsEnabled(false); } });
    return () => { cancelled = true; };
  }, [facility]);

  // Appointment-request form for a claimed listing — see
  // requestAppointment() in src/lib/starkwell.ts.
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestName, setRequestName] = useState("");
  const [requestContact, setRequestContact] = useState("");
  const [requestMessage, setRequestMessage] = useState("");
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestSent, setRequestSent] = useState(false);

  useEffect(() => {
    setShowRequestForm(false); setRequestSent(false); setRequestError(null);
    setRequestName(""); setRequestContact(""); setRequestMessage("");
  }, [facility]);

  async function handleRequestAppointment() {
    if (!facility?.facility_key || !requestName.trim() || !requestContact.trim()) return;
    setRequestSubmitting(true);
    setRequestError(null);
    try {
      await requestAppointment(facility.facility_key, {
        patient_name: requestName.trim(),
        contact: requestContact.trim(),
        message: requestMessage.trim() || undefined,
      });
      setRequestSent(true);
      setShowRequestForm(false);
    } catch (e) {
      setRequestError(
        e instanceof Error && e.message.startsWith("429")
          ? "Too many requests sent recently — please try again later."
          : "Couldn't send that request — please try again."
      );
    } finally {
      setRequestSubmitting(false);
    }
  }

  async function handleSubmitReview() {
    if (!facility?.facility_key || reviewRating < 1) return;
    setReviewSubmitting(true);
    setReviewError(null);
    try {
      await submitFacilityReview(facility.facility_key, {
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
        author_name: reviewName.trim() || undefined,
      });
      setReviewSubmitted(true);
      setShowReviewForm(false);
      loadReviews(facility.facility_key);
    } catch (e) {
      setReviewError(
        e instanceof Error && e.message.startsWith("429")
          ? "Too many reviews submitted recently — please try again later."
          : "Couldn't submit that review — please try again."
      );
    } finally {
      setReviewSubmitting(false);
    }
  }

  useEffect(() => { listCategories().then(setCategories).catch(() => {}); }, []);
  useEffect(() => { listPlans().then(setPlans).catch(() => {}); }, []);
  useEffect(() => {
    if (!selected) { setCash(new Map()); return; }
    let cancelled = false;
    getCashPrices(selected.service_key).then(rows => {
      if (cancelled) return;
      const m = new Map<string, CashPrice>();
      for (const r of rows) m.set(r.address.trim().toUpperCase(), r);
      setCash(m);
    });
    return () => { cancelled = true; };
  }, [selected]);
  // Default the input to the plan's full deductible — the common case is that
  // none of it has been met yet, and it makes the number concrete immediately.
  useEffect(() => {
    if (plan?.deductible != null) setDedLeft(String(plan.deductible));
  }, [plan]);

  function toggleCompareFacility(f: Facility) {
    setCompareFacilities(cur => {
      const key = `${f.address}|${f.city}`;
      if (cur.some(x => `${x.address}|${x.city}` === key)) {
        return cur.filter(x => `${x.address}|${x.city}` !== key);
      }
      return cur.length >= MAX_COMPARE ? cur : [...cur, f];
    });
  }
  function toggleCompareProvider(p: ProviderPrice) {
    setCompareProviders(cur => {
      const key = `${p.npi}-${p.component}-${p.median_rate}`;
      if (cur.some(x => `${x.npi}-${x.component}-${x.median_rate}` === key)) {
        return cur.filter(x => `${x.npi}-${x.component}-${x.median_rate}` !== key);
      }
      return cur.length >= MAX_COMPARE ? cur : [...cur, p];
    });
  }

  async function runSearch(q: string, cat: string) {
    setLoading(true); setError(null);
    setSelected(null); setFacility(null); setFacilities([]); setProviders([]);
    setCompareFacilities([]); setCompareProviders([]);
    setAiQuery(""); setAiTried(false); setAiError(null); setSearchToken(null);
    try {
      const r = await searchServicesWithToken(q, {
        category: cat === "all" ? undefined : cat, limit: 24,
        categories: browseCategories.length ? browseCategories : undefined,
        keys: browseKeys.length ? browseKeys : undefined,
      });
      setServices(r.results);
      setSearchToken(r.searchToken);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setLoading(false); }
  }

  // Only reachable after a normal keyword search already rendered zero
  // results (see the empty-results branch below) — never runs on the main
  // search path, so a slow/unavailable AI call can't affect normal search.
  async function runAiSearch() {
    if (!searchToken) {
      // Shouldn't happen — this box only renders after a zero-result
      // search set one — but fail honestly rather than call the server
      // with nothing and let it reject with a generic error.
      setAiError("Please run a search first.");
      setAiTried(true);
      return;
    }
    setAiLoading(true); setAiError(null);
    try {
      const r = await aiSearchServices(aiQuery, searchToken);
      if (!r.enabled) {
        setAiError("AI search isn't turned on for this site yet — try the exact procedure name.");
      } else if (r.error) {
        setAiError("Couldn't reach the AI matcher just now — try the exact procedure name.");
      } else if (r.results.length === 0) {
        setAiError(null); // falls through to the generic "no matches" message
      } else {
        setServices(r.results);
      }
    } catch (e) {
      setAiError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiTried(true);
      setAiLoading(false);
    }
  }

  useEffect(() => { runSearch(query, category); /* eslint-disable-next-line */ }, [category, browseCategories, browseKeys]);

  // Layer 2 — places offering the chosen procedure.
  useEffect(() => {
    if (!selected || facility) return;
    let cancelled = false;
    setLoading(true); setError(null);
    getFacilities(selected.service_key, {
      city: city || undefined, namedOnly, limit: 25,
      planId: planId || undefined,
      deductibleRemaining: dedLeft === "" ? undefined : Number(dedLeft),
      nearLat: nearLoc?.lat, nearLng: nearLoc?.lng,
    })
      .then(r => { if (!cancelled) setFacilities(r); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [selected, facility, city, namedOnly, planId, dedLeft, nearLoc]);

  // Layer 3 — individual providers at the chosen place.
  useEffect(() => {
    if (!selected || !facility) return;
    let cancelled = false;
    setLoading(true); setError(null);
    getProviders(selected.service_key, {
      address: facility.address, city: facility.city,
      trustedOnly, comparableOnly, sort, limit: 50,
    })
      .then(r => { if (!cancelled) setProviders(r.results); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [selected, facility, trustedOnly, comparableOnly, sort]);

  const points: MapPoint[] = useMemo(() => {
    if (facility) {
      // ONE pin, not one per provider. Layer 3 is filtered to a single address,
      // so every provider shares a coordinate: mapping them individually stacks
      // 50 identical markers on one point and reports "50 of 50 shown", which is
      // true and useless. The map's job here is "where is this place".
      return [{
        key: `${facility.address}|${facility.city}`,
        label: facilityLabel(facility),
        city: facility.city,
        lat: facility.lat, lng: facility.lng,
        location_grade: facility.location_grade,
        price: facility.median_price,
        detail: `${providers.length} shown · ${formatPrice(facility.low_price)}–${formatPrice(facility.high_price)}`,
      }];
    }
    return facilities.map(f => ({
      key: `${f.address}|${f.city}`, label: facilityLabel(f), city: f.city,
      lat: f.lat, lng: f.lng, location_grade: f.location_grade,
      price: f.median_price,
      detail: `${f.providers} contracted providers · ${formatPrice(f.low_price)}–${formatPrice(f.high_price)}`,
    }));
  }, [facility, providers, facilities]);

  // The number a sort should act on is whichever one the card is actually
  // showing as its headline: what-you-pay when a plan is priced, list price
  // otherwise. A location with no rate on the member's network has no number
  // to sort by at all — those sink to the bottom regardless of direction,
  // same as "no data" would in any price list.
  const sortedFacilities = useMemo(() => {
    const headline = (f: Facility) =>
      plan ? (f.your_cost ?? null) : f.median_price;
    // Mental-health clinics listed for a physical service (nobody there confirmed
    // to perform it) always sit last, whatever the sort.
    const clinicsLast = (list: Facility[]) => [
      ...list.filter(f => !f.mental_health_clinic),
      ...list.filter(f => f.mental_health_clinic),
    ];
    if (facilitySort === "recommended") return clinicsLast(facilities);
    const withPrice = facilities.filter(f => headline(f) != null);
    const withoutPrice = facilities.filter(f => headline(f) == null);
    withPrice.sort((a, b) => {
      const diff = (headline(a) as number) - (headline(b) as number);
      return facilitySort === "price_asc" ? diff : -diff;
    });
    return clinicsLast([...withPrice, ...withoutPrice]);
  }, [facilities, facilitySort, plan]);

  // Same headline number every card already shows, just framed as the gap
  // between the cheapest and priciest real option instead of a bare range —
  // concrete savings read as more persuasive than two numbers side by side.
  // Needs a real second facility to mean anything; one location has no "or".
  const savingsRange = useMemo(() => {
    const headline = (f: Facility) => plan ? (f.your_cost ?? null) : f.median_price;
    // A mental-health clinic's rate is not a price anyone can get this service for.
    const priced = facilities.filter(f => !f.mental_health_clinic)
      .map(headline).filter((p): p is number => p != null);
    if (priced.length < 2) return null;
    const lo = Math.min(...priced), hi = Math.max(...priced);
    return hi > lo ? { lo, hi, diff: hi - lo } : null;
  }, [facilities, plan]);

  return (
    <div className="min-h-screen bg-gray-50">
      <SiteHeader />

      <main className={`container mx-auto px-6 py-8 max-w-7xl ${
        (!facility && compareFacilities.length > 0) || (facility && compareProviders.length > 0)
          ? "pb-28" : ""}`}
      >
        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-1">
          What will it cost, and where should I go?
        </h1>
        <p className="text-gray-600 mb-6">
          Prices are <GlossaryTerm term="negotiated rate">negotiated rates</GlossaryTerm> published by insurers.
        </p>

        {/* Same framed-card pattern as the Home hero search — a shadowed
            card with a grey inner border and tall, borderless inputs —
            reused deliberately so this page reads as the same product
            instead of a plainer tool bolted onto it. */}
        <Card className="shadow-xl border-gray-200 max-w-3xl mb-6">
          <CardContent className="p-2 rounded-[5px] bg-[#cbcbcb]">
            <form
              className="flex flex-col sm:flex-row gap-2"
              onSubmit={e => { e.preventDefault(); runSearch(query, category); }}
            >
              <div className="relative flex-1">
                <Label htmlFor="search-query" className="sr-only">Procedure, symptom, or lab test</Label>
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-gray-500" />
                <Input
                  id="search-query"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="MRI knee, colonoscopy, blood test…"
                  className="pl-12 h-14 border-0 focus-visible:ring-0 text-base"
                />
              </div>
              {/* Kept visible here, not just as a post-selection sidebar filter —
                  Home already promises "procedure + location" together, and the
                  city stayed set once picked, so it should stay visible once picked. */}
              <div className="relative sm:w-56">
                <Label htmlFor="search-city" className="sr-only">City</Label>
                <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-gray-500" />
                <Input
                  id="search-city"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  placeholder="City, e.g. PROVO"
                  className="pl-12 h-14 border-0 focus-visible:ring-0 text-base"
                />
              </div>
              <Button
                type="submit"
                size="lg"
                disabled={loading}
                className="bg-blue-600 hover:bg-blue-700 h-14 px-8 text-base"
              >
                {loading ? "Searching…" : "Search"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* User-facing text only. The previous version printed the raw error
            and "Is the serving API running on port 8001?" — developer language
            that would appear in front of whoever is watching. The detail is
            still available, but folded away and sent to the console for us. */}
        {error && (
          <div role="alert" className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium">Prices are temporarily unavailable</p>
                <p className="mt-1">
                  We couldn&rsquo;t reach the pricing service just now. Try again in a
                  moment — nothing is wrong with your search.
                </p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-amber-700">
                    Technical detail
                  </summary>
                  <p className="mt-1 font-mono text-xs break-all">{error}</p>
                </details>
              </div>
            </div>
          </div>
        )}

        {/* Breadcrumb */}
        {selected && (
          <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
            <Button
              variant="ghost" size="sm"
              onClick={() => {
                setSelected(null); setFacility(null);
                setCompareFacilities([]); setCompareProviders([]);
              }}
            >
              <ArrowLeft className="h-4 w-4 mr-1" /> All procedures
            </Button>
            <span className="text-gray-500">/</span>
            <button
              className="text-blue-600 hover:underline disabled:text-gray-900 disabled:no-underline"
              disabled={!facility}
              onClick={() => { setFacility(null); setCompareProviders([]); }}
            >
              {selected.display_name}
            </button>
            {facility && (
              <>
                <span className="text-gray-500">/</span>
                <span className="text-gray-900 font-medium">{facilityLabel(facility)}</span>
              </>
            )}
          </div>
        )}

        <div className="grid lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1">
            <Card className="lg:sticky lg:top-24 border-2 border-gray-200">
              <CardContent className="p-5 space-y-5">
                {/* Insurance first — it changes every number below it. Carrier,
                    then plan: a flat list of 158 plan names made it impossible
                    to find your own without already knowing its exact title. */}
                <div>
                  <Label htmlFor="insurance-carrier" className="text-sm font-semibold text-gray-900 mb-2 block">
                    Insurance carrier
                  </Label>
                  <Select
                    value={issuer || "none"}
                    onValueChange={v => {
                      setIssuer(v === "none" ? "" : v);
                      setPlanId("");
                    }}
                  >
                    <SelectTrigger id="insurance-carrier"><SelectValue placeholder="Select your carrier" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No plan — show list prices</SelectItem>
                      {issuers.map(i => (
                        <SelectItem key={i} value={i}>{i}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {issuer && (
                  <div>
                    <Label htmlFor="insurance-plan" className="text-sm font-semibold text-gray-900 mb-2 block">
                      Your plan
                    </Label>
                    <Select value={planId || "none"} onValueChange={v => setPlanId(v === "none" ? "" : v)}>
                      <SelectTrigger id="insurance-plan"><SelectValue placeholder="Select your plan" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Select a plan…</SelectItem>
                        {plansForIssuer.map(p => (
                          <SelectItem key={p.plan_id} value={p.plan_id}>
                            {p.plan_name}{p.metal ? ` · ${p.metal}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {plan && (
                  <p className="-mt-3 text-xs text-gray-500">
                    {plan.deductible != null && (
                      <>{formatPrice(plan.deductible)} <GlossaryTerm term="deductible" /></>
                    )}
                    {plan.moop != null && (
                      <> · {formatPrice(plan.moop)} <GlossaryTerm term="out-of-pocket maximum">max out-of-pocket</GlossaryTerm></>
                    )}
                    {isHSA(plan) && <> · HSA-eligible</>}
                  </p>
                )}

                {plan && (
                  <div>
                    <Label htmlFor="ded" className="text-sm font-semibold text-gray-900 mb-2 block">
                      <GlossaryTerm term="deductible">Deductible</GlossaryTerm> left this year
                    </Label>
                    <Input
                      id="ded"
                      type="number"
                      min={0}
                      value={dedLeft}
                      onChange={e => setDedLeft(e.target.value)}
                      placeholder={String(plan.deductible ?? 0)}
                    />
                    {/* Only the member knows this. It lives in the insurer's
                        claims system, and no public file carries it. */}
                    <p className="mt-1 text-xs text-gray-500">
                      Your insurer&rsquo;s app or a recent claim shows this. Set it to 0
                      if you&rsquo;ve already met your deductible.
                    </p>
                  </div>
                )}

                <div>
                  <Label htmlFor="category-filter" className="text-sm font-semibold text-gray-900 mb-2 block">
                    Category
                  </Label>
                  <Select
                    value={category}
                    onValueChange={c => {
                      setBrowseCategories([]); setBrowseKeys([]); setCategory(c);
                    }}
                  >
                    <SelectTrigger id="category-filter"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All categories</SelectItem>
                      {categories.map(c => (
                        <SelectItem key={c.category} value={c.category}>
                          {c.category} ({c.services})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selected && !facility && (
                  <>
                    {canLocate && <div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={shareLocation}
                        disabled={locStatus === "loading"}
                        className="w-full justify-start"
                      >
                        <LocateFixed className="h-4 w-4 mr-2" />
                        {nearLoc
                          ? "Sorted by distance"
                          : locStatus === "loading" ? "Finding you…" : "Sort by distance from me"}
                      </Button>
                      {locStatus === "denied" && (
                        <p className="mt-1 text-xs text-gray-500">
                          Location wasn&rsquo;t shared — results stay sorted by provider count.
                        </p>
                      )}
                    </div>}
                    <label className="flex items-start gap-2 cursor-pointer">
                      <Checkbox
                        checked={namedOnly}
                        onCheckedChange={v => setNamedOnly(Boolean(v))}
                        className="mt-0.5"
                      />
                      <span className="text-sm text-gray-700">
                        Named facilities only
                        <span className="block text-xs text-gray-500">
                          Hospitals matched to the CMS facility list
                        </span>
                      </span>
                    </label>
                  </>
                )}

                {selected && facility && (
                  <div className="space-y-3">
                    <Label className="text-sm font-semibold text-gray-900 block">Show</Label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <Checkbox
                        checked={comparableOnly}
                        onCheckedChange={v => setComparableOnly(Boolean(v))}
                        className="mt-0.5"
                      />
                      <span className="text-sm text-gray-700">
                        Like-for-like prices
                        <span className="block text-xs text-gray-500">
                          One billing component, so prices are comparable
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <Checkbox
                        checked={trustedOnly}
                        onCheckedChange={v => setTrustedOnly(Boolean(v))}
                        className="mt-0.5"
                      />
                      <span className="text-sm text-gray-700">
                        Confirmed providers only
                        <span className="block text-xs text-gray-500">
                          Hide rates we cannot tie to this procedure
                        </span>
                      </span>
                    </label>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-3">
            {/* Shown only before anyone has typed anything — a blank search
                box is the single biggest drop-off point for someone who
                doesn't already know medical terminology. These are real,
                well-covered catalog entries (picked by hand, not just
                whatever has the most providers), so every one of them is
                guaranteed to return results. */}
            {!selected && !query.trim() && (
              <div className="mb-5">
                <p className="text-sm font-medium text-gray-700 mb-2">
                  Not sure what to search for? Try one of these:
                </p>
                <div className="flex flex-wrap gap-2">
                  {POPULAR_SEARCHES.map(term => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => { setQuery(term); runSearch(term, category); }}
                      className="rounded-full border border-gray-300 bg-white px-3.5 py-1.5 text-sm text-gray-700 hover:border-blue-400 hover:text-blue-600"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mental health note: shown whenever any result is a mental
                health service. The prices here are what insurers have
                agreed to pay, which is not the same as a patient's
                out-of-pocket cost, and many therapists don't take
                insurance at all. */}
            {!selected && (query.trim() || category === "Mental health") &&
              services.some(s => s.category === "Mental health") && (
              <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-gray-700">
                <p className="font-medium text-gray-900 mb-1">About mental health prices</p>
                <p>
                  These are the rates insurers have negotiated with these providers, not
                  necessarily what you will owe. Many therapists do not take insurance and
                  set their own self-pay fees, which are not included here. If you plan to
                  pay yourself, ask the provider what their self-pay fee is.
                </p>
                <p className="mt-2">
                  If you or someone you know is in crisis, call or text{" "}
                  <strong>988</strong> (Suicide &amp; Crisis Lifeline) any time.
                </p>
              </div>
            )}

            {/* Layer 1 — procedures */}
            {!selected && (
              <div className="grid gap-3 sm:grid-cols-2">
                {services.map(s => (
                  <div
                    key={s.service_key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelected(s)}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(s); }
                    }}
                    className="text-left rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Card className="h-full bg-white transition hover:border-blue-400">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-gray-900">{s.display_name}</p>
                            <p className="text-sm text-gray-500">{s.category}</p>
                          </div>
                          <div className="flex items-start gap-1.5 shrink-0">
                            <div className="text-right">
                              <p className="font-semibold text-gray-900">
                                {formatPrice(s.typical_price)}
                              </p>
                              <p className="text-xs text-gray-500">typical</p>
                            </div>
                            <button
                              type="button"
                              onClick={e => { e.stopPropagation(); handleToggleSavedService(s); }}
                              aria-label={savedServiceKeys.has(s.service_key) ? "Remove from saved procedures" : "Save this procedure"}
                              aria-pressed={savedServiceKeys.has(s.service_key)}
                              className="p-1 -m-1 -mt-1.5 text-gray-300 hover:text-blue-600"
                            >
                              <Bookmark
                                className={`h-4 w-4 ${savedServiceKeys.has(s.service_key) ? "fill-blue-600 text-blue-600" : ""}`}
                              />
                            </button>
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-gray-500">
                          {s.providers.toLocaleString()}{" "}
                          {s.providers_basis === "all" ? "providers with a rate on file" : "matching providers"}
                          <TermInfo
                            text={s.providers_basis === "all"
                              ? "Everyone an insurer lists with a rate for this service. We don't yet have enough evidence to tell which of them actually perform it, so this count may include providers who don't."
                              : "Providers who have billed Medicare for this service, or whose registered specialty fits it. We leave out providers who only appear because an insurer's contract lists the code."}
                          />
                          {" "}·{" "}
                          typical {formatPrice(s.low_price)}–{formatPrice(s.high_price)}
                          <FullRangeInfo note={fullRangeNote(s.low_price_full, s.high_price_full)} />
                        </p>
                      </CardContent>
                    </Card>
                  </div>
                ))}
                {loading && services.length === 0 && (
                  <>
                    {Array.from({ length: 6 }).map((_, i) => <ResultCardSkeleton key={i} />)}
                  </>
                )}
                {!loading && services.length === 0 && !error && (
                  <div className="sm:col-span-2 space-y-3">
                    <p className="text-gray-500">No procedures matched “{query}”.</p>
                    {/* Quiet, contextual — not a nav-level destination. Shows
                        up exactly when someone typed a drug name into the
                        procedure search and got nothing, which is the one
                        moment this is actually relevant. */}
                    <p className="text-sm text-gray-500">
                      Looking for a prescription instead?{" "}
                      <button
                        type="button"
                        onClick={() => navigate("/drug-prices")}
                        className="text-blue-600 hover:underline"
                      >
                        Check Cost Plus Drugs prices
                      </button>
                    </p>
                    {!aiTried && (
                      <div className="space-y-2 max-w-lg">
                        <p className="text-sm text-gray-600">
                          Try describing what&rsquo;s going on instead:
                        </p>
                        <Textarea
                          value={aiQuery}
                          onChange={e => setAiQuery(e.target.value)}
                          maxLength={300}
                          placeholder="e.g. my knee hurts when I climb stairs"
                          disabled={aiLoading}
                        />
                        <Button
                          onClick={runAiSearch}
                          disabled={aiLoading || aiQuery.trim().length < 3}
                        >
                          {aiLoading ? "Searching…" : "Find matching procedures"}
                        </Button>
                        <p className="text-xs text-gray-500">
                          This description is sent to an AI service to help match it to a procedure.
                        </p>
                      </div>
                    )}
                    {aiLoading && (
                      <div className="grid gap-3 sm:grid-cols-2 max-w-lg">
                        {Array.from({ length: 3 }).map((_, i) => <ResultCardSkeleton key={i} />)}
                      </div>
                    )}
                    {aiTried && !aiLoading && services.length === 0 && (
                      <p className="text-gray-500">
                        {aiError ?? "No matches found for that either — try the exact procedure name."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Layers 2 and 3 share the map / list split */}
            {selected && (
              <>
                {facility && (
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <p className="text-sm text-gray-600">
                      {facility.address}, {facility.city}
                    </p>
                    <Select value={sort} onValueChange={v => setSort(v as ProviderSort)}>
                      <SelectTrigger className="w-[210px] bg-white"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(SORT_LABEL) as ProviderSort[]).map(k => (
                          <SelectItem key={k} value={k}>{SORT_LABEL[k]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {facility && listingClaims.length > 0 && (
                  <Card className="mb-4 border-teal-200 bg-teal-50/40">
                    <CardContent className="p-4 space-y-3">
                      {listingClaims.map((c, i) => (
                        <div key={i} className={i > 0 ? "pt-3 border-t border-teal-200" : ""}>
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <h3 className="font-medium text-gray-900">{c.practice_name}</h3>
                            <Badge variant="outline" className="bg-teal-50 text-teal-700 border-teal-200">
                              Claimed by this practice
                            </Badge>
                          </div>
                          {c.description && (
                            <p className="text-sm text-gray-700 whitespace-pre-wrap">{c.description}</p>
                          )}
                          <PracticeDetails claim={c} />
                        </div>
                      ))}

                      <div className="pt-3 border-t border-teal-200">
                        {!appointmentsEnabled ? (
                          <AppointmentRequestsNotLive />
                        ) : requestSent ? (
                          <p className="text-sm text-green-700 flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4" />
                            Request sent — the practice will reach out to you directly.
                          </p>
                        ) : showRequestForm ? (
                          <div className="space-y-2 max-w-sm">
                            <Input
                              placeholder="Your name"
                              value={requestName}
                              onChange={e => setRequestName(e.target.value)}
                              maxLength={120}
                            />
                            <Input
                              placeholder="Phone or email so they can reach you"
                              value={requestContact}
                              onChange={e => setRequestContact(e.target.value)}
                              maxLength={200}
                            />
                            <Textarea
                              placeholder="What you'd like to be seen for (optional)"
                              value={requestMessage}
                              onChange={e => setRequestMessage(e.target.value)}
                              maxLength={1000}
                              rows={2}
                            />
                            {requestError && <p className="text-sm text-red-700" role="alert">{requestError}</p>}
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={handleRequestAppointment}
                                disabled={requestSubmitting || !requestName.trim() || !requestContact.trim()}
                                className="bg-teal-600 hover:bg-teal-700"
                              >
                                {requestSubmitting ? "Sending…" : "Send request"}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setShowRequestForm(false)}>
                                Cancel
                              </Button>
                            </div>
                            <p className="text-xs text-gray-500">
                              This isn't a confirmed appointment — the practice will contact you to schedule.
                            </p>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => setShowRequestForm(true)}
                            className="bg-teal-600 hover:bg-teal-700"
                          >
                            Request an appointment
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {facility && (
                  <Card className="mb-4">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-medium text-gray-900">Reviews</h3>
                          {reviews?.sources.starkwell && (
                            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">
                              <Star className="h-3 w-3 mr-1 fill-amber-500" />
                              {reviews.sources.starkwell.average}/5 · {reviews.sources.starkwell.count}{" "}
                              Starkwell {reviews.sources.starkwell.count === 1 ? "review" : "reviews"}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleSavedFacility(facility)}
                            className={savedFacilityKeys.has(facility.facility_key) ? "text-blue-600 border-blue-200" : ""}
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 mr-1.5 ${savedFacilityKeys.has(facility.facility_key) ? "fill-blue-600 text-blue-600" : ""}`}
                            />
                            {savedFacilityKeys.has(facility.facility_key) ? "Saved" : "Save this location"}
                          </Button>
                          {!showReviewForm && (
                            <Button size="sm" variant="outline" onClick={() => setShowReviewForm(true)}>
                              Write a review
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                        <a
                          href={googleMapsSearchUrl(facility)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline"
                        >
                          See reviews on Google
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() => navigate("/new-patient-guide")}
                          className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline"
                        >
                          New here? What to bring to your visit
                        </button>
                      </div>

                      {reviewSubmitted && (
                        <p className="text-sm text-emerald-700 mt-2">
                          Thanks — your review has been posted.
                        </p>
                      )}

                      {showReviewForm && (
                        <div className="mt-3 p-3 bg-gray-50 rounded-lg space-y-3">
                          <div>
                            <Label className="text-xs text-gray-600 mb-1 block">Your rating</Label>
                            <div className="flex gap-1">
                              {[1, 2, 3, 4, 5].map(n => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => setReviewRating(n)}
                                  aria-label={`${n} star${n === 1 ? "" : "s"}`}
                                  className="p-0.5"
                                >
                                  <Star
                                    className={`h-6 w-6 ${n <= reviewRating ? "fill-amber-400 text-amber-400" : "text-gray-300"}`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <Label htmlFor="review-comment" className="text-xs text-gray-600 mb-1 block">
                              Comment (optional)
                            </Label>
                            <Textarea
                              id="review-comment"
                              value={reviewComment}
                              onChange={e => setReviewComment(e.target.value.slice(0, 1000))}
                              placeholder="What was your experience like?"
                              rows={3}
                            />
                          </div>
                          <div>
                            <Label htmlFor="review-name" className="text-xs text-gray-600 mb-1 block">
                              Your name (optional)
                            </Label>
                            <Input
                              id="review-name"
                              value={reviewName}
                              onChange={e => setReviewName(e.target.value.slice(0, 80))}
                              placeholder="Anonymous"
                            />
                          </div>
                          {reviewError && <p className="text-sm text-red-600">{reviewError}</p>}
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              disabled={reviewRating < 1 || reviewSubmitting}
                              onClick={handleSubmitReview}
                            >
                              {reviewSubmitting ? "Posting…" : "Post review"}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setShowReviewForm(false)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}

                      {reviewsLoading && (
                        <p className="text-sm text-gray-500 mt-3">Loading reviews…</p>
                      )}

                      {!reviewsLoading && reviews?.reviews.length === 0 && !showReviewForm && (
                        <p className="text-sm text-gray-500 mt-3">
                          No reviews yet — be the first to share your experience.
                        </p>
                      )}

                      {!reviewsLoading && reviews && reviews.reviews.length > 0 && (
                        <ul className="mt-3 space-y-3 divide-y divide-gray-100">
                          {reviews.reviews.map((r, i) => (
                            <li key={i} className={i === 0 ? "" : "pt-3"}>
                              <div className="flex items-center gap-2 flex-wrap">
                                <div className="flex">
                                  {[1, 2, 3, 4, 5].map(n => (
                                    <Star
                                      key={n}
                                      className={`h-3.5 w-3.5 ${n <= r.rating ? "fill-amber-400 text-amber-400" : "text-gray-300"}`}
                                    />
                                  ))}
                                </div>
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0 bg-gray-50 text-gray-500 border-gray-200"
                                >
                                  {r.source === "starkwell" ? "Starkwell" : r.source}
                                </Badge>
                                <span className="text-xs text-gray-500">
                                  {r.author_name || "Anonymous"} · {new Date(r.created_at).toLocaleDateString()}
                                </span>
                              </div>
                              {r.comment && <p className="text-sm text-gray-700 mt-1">{r.comment}</p>}
                              {r.reply_text && (
                                <div className="mt-2 ml-3 pl-3 border-l-2 border-teal-200">
                                  <p className="text-xs text-gray-500">
                                    Response from the practice{r.reply_at ? ` · ${new Date(r.reply_at).toLocaleDateString()}` : ""}
                                  </p>
                                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{r.reply_text}</p>
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                )}

                {!facility && savingsRange && (
                  <div className="mb-4 flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                    <PiggyBank className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <p className="text-sm text-emerald-900">
                      <strong>
                        {plan ? "Your cost" : "The price"} ranges from{" "}
                        {formatPrice(savingsRange.lo)} to {formatPrice(savingsRange.hi)}
                      </strong>{" "}
                      for the exact same {selected?.display_name} procedure depending on where you go —
                      choosing a lower-priced location here could save you up to {formatPrice(savingsRange.diff)}.
                    </p>
                  </div>
                )}

                {/* Facilities arrived ordered by provider count. The price
                    spread between them is usually the whole reason to be
                    looking, so this gets the same sort control Layer 3 has
                    always had. */}
                {!facility && facilities.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <p className="text-sm text-gray-600">
                      {facilities.length} location{facilities.length === 1 ? "" : "s"}
                    </p>
                    <Select value={facilitySort} onValueChange={v => setFacilitySort(v as ProviderSort)}>
                      <SelectTrigger className="w-[210px] bg-white"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="recommended">Most providers</SelectItem>
                        <SelectItem value="price_asc">{SORT_LABEL.price_asc}</SelectItem>
                        <SelectItem value="price_desc">{SORT_LABEL.price_desc}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="mb-3 flex items-start gap-2 rounded-md border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
                  <Info className="h-4 w-4 mt-0.5 shrink-0" />
                  {facility ? (
                    <p>
                      Individual providers billing at this address. Insurers publish rates by
                      contract, so a provider can be listed with a rate for a service they rarely
                      or never perform. The badge on each row shows how much evidence we have
                      that they do.
                    </p>
                  ) : plan ? (
                    <p>
                      Priced for <strong>{plan.plan_name}</strong> using that plan&rsquo;s own
                      network rate and cost sharing. Locations marked{" "}
                      <strong>check coverage</strong> publish no rate on your network —
                      confirm with your insurer before booking.
                    </p>
                  ) : (
                    <p>
                      Places are grouped by street address. The price shown is the{" "}
                      <strong>median</strong> across everyone with a published rate there, with the
                      range beside it — one low price at a large campus is not the price of going.
                      &ldquo;Contracted providers&rdquo; counts everyone an insurer lists at an
                      address, including some who never perform this procedure; the count on each
                      service card shows only providers we have evidence for.
                      Pick your insurance to see what <em>you</em> would pay.
                    </p>
                  )}
                </div>

                {/* The homepage makes a fuller version of this claim, then it
                    disappears — by the time someone's comparing actual prices
                    is exactly when they'd want the reassurance the number is
                    real. This is Starkwell's answer to a star rating; it
                    should be visible where the decision is happening, not
                    just above the fold on Home. */}
                <div className="mb-4 flex items-center gap-1.5 text-xs text-gray-500">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  These are the rates insurers have negotiated with providers, taken straight
                  from their published files. Each rate is the total price for the service; you
                  and your plan split it depending on your coverage. They&rsquo;re not quotes: your final price can
                  differ with your plan, deductible, and what&rsquo;s actually billed. Use them
                  to compare options and know what to expect before you call.
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="lg:sticky lg:top-24 h-fit order-2 lg:order-1">
                    <ProviderMap providers={points} />
                  </div>

                  <div className="space-y-3 order-1 lg:order-2">
                    {/* Layer 2 — places */}
                    {!facility && sortedFacilities.map(f => {
                      const key = `${f.address}|${f.city}`;
                      const inCompare = compareFacilities.some(
                        x => `${x.address}|${x.city}` === key);
                      return (
                      <div
                        key={key}
                        role="button"
                        tabIndex={0}
                        onClick={() => setFacility(f)}
                        onKeyDown={e => {
                          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFacility(f); }
                        }}
                        className="w-full text-left rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <Card className={`bg-white transition hover:border-blue-400 ${f.mental_health_clinic ? "opacity-70" : ""}`}>
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-medium text-gray-900 truncate">
                                    {facilityLabel(f)}
                                  </p>
                                  <button
                                    type="button"
                                    title={inCompare ? "Remove from comparison" : "Add to comparison"}
                                    aria-pressed={inCompare}
                                    onClick={e => { e.stopPropagation(); toggleCompareFacility(f); }}
                                    disabled={!inCompare && compareFacilities.length >= MAX_COMPARE}
                                    className={`shrink-0 rounded-md border p-1 transition disabled:opacity-30 disabled:cursor-not-allowed ${
                                      inCompare
                                        ? "bg-blue-600 border-blue-600 text-white"
                                        : "bg-white border-gray-200 text-gray-500 hover:text-blue-600 hover:border-blue-300"}`}
                                  >
                                    <Scale className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                {/* Always show the street when the label is a
                                    NAME, because several addresses can share
                                    one system label — three sites all read
                                    "University of Utah Health, Salt Lake City",
                                    and the street is what tells them apart. */}
                                <p className="text-sm text-gray-500 flex items-center gap-1">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  {f.name_source ? `${f.address}, ${f.city}` : f.city}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {f.mental_health_clinic && (
                                    <Badge
                                      variant="outline"
                                      className="bg-gray-50 text-gray-700 border-gray-300"
                                      title="Most providers registered at this address are mental-health or trainee clinicians, and none is confirmed to perform this service. An insurer contract lists a rate for it, which is not the same as the clinic offering it."
                                    >
                                      Mental health clinic · none confirmed for this service
                                    </Badge>
                                  )}
                                  <Badge variant="outline" className="bg-white text-gray-600">
                                    {f.providers} contracted {f.providers === 1 ? "provider" : "providers"}
                                  </Badge>
                                  {f.distance_miles != null && (
                                    <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                                      <LocateFixed className="h-3 w-3 mr-1" />
                                      {f.distance_miles} mi
                                    </Badge>
                                  )}
                                  {f.rating && /^\d$/.test(f.rating) && (
                                    <Badge
                                      variant="outline"
                                      className="bg-amber-50 text-amber-700 border-amber-200"
                                    >
                                      <Star className="h-3 w-3 mr-1" />
                                      {f.rating}/5 CMS
                                    </Badge>
                                  )}
                                  {/* Different CMS survey from the overall
                                      rating above — HCAHPS patient-experience
                                      stars, with the real survey count so it
                                      reads as evidence, not a bare number. */}
                                  {f.patient_star != null && (
                                    <Badge
                                      variant="outline"
                                      className="bg-emerald-50 text-emerald-700 border-emerald-200"
                                    >
                                      <Star className="h-3 w-3 mr-1" />
                                      {f.patient_star}/5 patient rating
                                      {f.surveys != null && ` (${f.surveys} surveys)`}
                                    </Badge>
                                  )}
                                  {f.name_source === "system" && (
                                    <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                                      health system
                                    </Badge>
                                  )}
                                  {f.name_source === "org" && (
                                    <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200">
                                      practice name
                                    </Badge>
                                  )}
                                  {f.name_source === "org_verified" && (
                                    <Badge
                                      variant="outline"
                                      className="bg-slate-50 text-slate-600 border-slate-200"
                                      title="Only one business is registered at this address, cross-checked against a matching phone number on a separate provider record — a real signal, but thinner than a confirmed name."
                                    >
                                      unconfirmed name
                                    </Badge>
                                  )}
                                  {!f.name_source && (
                                    <Badge variant="outline" className="bg-slate-50 text-slate-600">
                                      unnamed location
                                    </Badge>
                                  )}
                                  {plan && f.network_coverage === "not_published" && (
                                    <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300">
                                      check coverage
                                    </Badge>
                                  )}
                                </div>
                                {/* Only the 102 CMS-tracked hospitals/ASCs have
                                    a facility_id — most physician offices
                                    won't, so this stays hidden rather than
                                    opening an empty dialog. */}
                                <div className="mt-1.5 flex items-center gap-3">
                                  {f.facility_id && (
                                    <button
                                      type="button"
                                      onClick={e => { e.stopPropagation(); setQualityFacility(f); }}
                                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 hover:underline"
                                    >
                                      <ClipboardList className="h-3 w-3" />
                                      Quality &amp; safety data
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      navigate(`/facility/${f.facility_key}?address=${encodeURIComponent(f.address)}&city=${encodeURIComponent(f.city)}`);
                                    }}
                                    className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 hover:underline"
                                  >
                                    <Building2 className="h-3 w-3" />
                                    View full profile
                                  </button>
                                </div>
                              </div>
                              {/* With a plan selected the headline becomes what
                                  the MEMBER pays; the negotiated rate drops to
                                  context. Without one it stays the list price. */}
                              <div className="text-right shrink-0">
                                {plan && f.your_cost != null ? (
                                  <>
                                    <p className="text-lg font-semibold text-gray-900">
                                      {formatPrice(f.your_cost)}
                                    </p>
                                    <p className="text-xs text-gray-500">you pay</p>
                                    <p className="text-xs text-gray-500 mt-1">
                                      {formatPrice(f.network_rate)} negotiated
                                    </p>
                                  </>
                                ) : plan && f.network_coverage === "not_published" ? (
                                  <>
                                    <p className="text-sm font-semibold text-amber-700">
                                      Not listed
                                    </p>
                                    <p className="text-xs text-gray-500 max-w-[7rem]">
                                      on your plan&rsquo;s network
                                    </p>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-lg font-semibold text-gray-900">
                                      {formatPrice(f.median_price)}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                      <GlossaryTerm term="median" />
                                    </p>
                                    <p className="text-xs text-gray-500">
                                      typical {formatPrice(f.low_price)}–{formatPrice(f.high_price)}
                                      <FullRangeInfo note={fullRangeNote(f.low_price_full, f.high_price_full)} />
                                    </p>
                                  </>
                                )}
                                {/* Self-pay price, where the hospital publishes one.
                                    ~22 Utah hospitals do, so most cards have none.

                                    THE COMPARISON IS ONLY DRAWN AGAINST what the
                                    member would actually pay. A cash price is a
                                    FACILITY charge; median_price is the service's
                                    headline component, which is the PHYSICIAN fee for
                                    73 of 166 services. Comparing those two made a
                                    knee X-ray read "$45 median vs $205 cash" — cash
                                    looking 4.5x worse when the two numbers are not
                                    measuring the same thing. Without a plan the cash
                                    price is shown as plain information, uncompared.

                                    Even against your_cost, "cheaper" is the exception:
                                    across 1,467 like-for-like pairs cash wins 26% of
                                    the time, median 1.54x the negotiated rate. */}
                                {(() => {
                                  const c = cash.get(f.address.trim().toUpperCase());
                                  if (!c) return null;
                                  const comparable = plan && f.your_cost != null;
                                  const cheaper = comparable && c.cash_price < (f.your_cost as number);
                                  return (
                                    <p className={`mt-1 text-xs ${
                                      cheaper ? "font-semibold text-emerald-700" : "text-gray-500"}`}>
                                      {formatPrice(c.cash_price)} cash price
                                      {cheaper && " — less than your share"}
                                    </p>
                                  );
                                })()}
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </div>
                      );
                    })}
                    {/* Shown only when a cash price is actually on screen.
                        Two separate traps, and the second is the one people
                        miss: money paid as self-pay does not accumulate, so a
                        cash payment leaves the deductible exactly where it was
                        and the next visit still costs full price. */}
                    {!facility && cash.size > 0 && facilities.some(
                      f => cash.has(f.address.trim().toUpperCase())) && (
                      <div className="rounded-md border border-gray-200 bg-white p-3 text-xs text-gray-600">
                        <p className="font-medium text-gray-800 mb-1">About cash prices</p>
                        <p>
                          These are the hospital&rsquo;s self-pay rates. If you have
                          insurance, a provider may not offer this price — and paying
                          cash usually <strong>does not count</strong> toward your
                          deductible or out-of-pocket maximum, so it won&rsquo;t reduce
                          what you owe later in the year. Ask the billing office before
                          you decide.
                        </p>
                      </div>
                    )}

                    {!facility && loading && facilities.length === 0 && (
                      <>
                        {Array.from({ length: 5 }).map((_, i) => <ResultCardSkeleton key={i} />)}
                      </>
                    )}
                    {!facility && !loading && facilities.length === 0 && !error && (
                      <p className="text-gray-500">
                        No locations{city ? ` in ${city}` : ""} for this procedure.
                      </p>
                    )}

                    {/* Layer 3 — providers */}
                    {facility && providers.map(p => {
                      const pkey = `${p.npi}-${p.component}-${p.median_rate}`;
                      const inCompare = compareProviders.some(
                        x => `${x.npi}-${x.component}-${x.median_rate}` === pkey);
                      return (
                      <Card key={pkey} className="bg-white">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="font-medium text-gray-900 truncate">
                                  {p.provider_name}
                                </p>
                                <button
                                  type="button"
                                  title={inCompare ? "Remove from comparison" : "Add to comparison"}
                                  aria-pressed={inCompare}
                                  onClick={() => toggleCompareProvider(p)}
                                  disabled={!inCompare && compareProviders.length >= MAX_COMPARE}
                                  className={`shrink-0 rounded-md border p-1 transition disabled:opacity-30 disabled:cursor-not-allowed ${
                                    inCompare
                                      ? "bg-blue-600 border-blue-600 text-white"
                                      : "bg-white border-gray-200 text-gray-500 hover:text-blue-600 hover:border-blue-300"}`}
                                >
                                  <Scale className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              {/* Real, not inferred — the provider's own NUCC
                                  taxonomy code. This is what turns fifty
                                  identical-looking rows into something a
                                  patient can actually tell apart by, without
                                  adding a rating or photo nobody can verify. */}
                              {p.specialty && (
                                <p className="text-sm text-gray-700">{p.specialty}</p>
                              )}
                              <p className="text-sm text-gray-500 flex items-center gap-1">
                                <MapPin className="h-3 w-3 shrink-0" />
                                {p.city ?? "—"}
                                {!isPreciseLocation(p.location_grade) && (
                                  <span className="text-amber-600">· approximate</span>
                                )}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={EVIDENCE_STYLE[p.evidence]}
                                  title={EVIDENCE_LABEL[p.evidence]}
                                >
                                  {EVIDENCE_SHORT[p.evidence]}
                                </Badge>
                                <TermInfo text={EVIDENCE_LABEL[p.evidence]} />
                                <Badge variant="outline" className="bg-white text-gray-600">
                                  {p.n_payers} {p.n_payers === 1 ? "plan" : "plans"}
                                </Badge>
                                {p.component && p.component !== "global" && (
                                  <>
                                    <Badge
                                      variant="outline"
                                      className="bg-amber-50 text-amber-700 border-amber-200"
                                    >
                                      {p.component === "professional"
                                        ? "interpretation fee only"
                                        : p.component}
                                    </Badge>
                                    {p.component === "professional" && (
                                      <TermInfo text="This is the physician's fee for interpreting the result — not the hospital or imaging center's charge for actually performing the test. You'll likely see a separate facility charge for the same visit." />
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-lg font-semibold text-gray-900">
                                {formatPrice(p.median_rate)}
                              </p>
                              {p.pct_of_medicare != null && (
                                <p className="text-xs text-gray-500 flex items-center justify-end">
                                  {Math.round(p.pct_of_medicare)}% of Medicare
                                  <TermInfo text="How this price compares to what Medicare pays for the same service. 100% means the same as Medicare; 250% means about 2.5 times what Medicare would pay." />
                                </p>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                      );
                    })}
                    {facility && loading && providers.length === 0 && (
                      <>
                        {Array.from({ length: 5 }).map((_, i) => <ResultCardSkeleton key={i} />)}
                      </>
                    )}
                    {facility && !loading && providers.length === 0 && !error && (
                      <p className="text-gray-500">No providers match these filters here.</p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {/* Compare tray. Scoped to whichever layer is on screen — facilities
          while browsing places, providers once inside one — so it never
          shows a stale selection from a layer the user has left. */}
      {!facility && compareFacilities.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 border-t border-gray-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
          <div className="container mx-auto px-6 py-3 max-w-7xl">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                <Scale className="h-4 w-4" /> Comparing {compareFacilities.length} of {MAX_COMPARE}
              </p>
              <button
                type="button"
                onClick={() => setCompareFacilities([])}
                className="text-xs text-gray-500 hover:text-gray-800"
              >
                Clear
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto">
              {compareFacilities.map(f => {
                const headline = plan
                  ? (f.your_cost != null ? formatPrice(f.your_cost) : "Not listed")
                  : formatPrice(f.median_price);
                return (
                  <div
                    key={`${f.address}|${f.city}`}
                    className="flex items-center gap-2 shrink-0 rounded-lg border border-gray-200 bg-gray-50 pl-3 pr-2 py-2 min-w-[220px]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-900 truncate">{facilityLabel(f)}</p>
                      <p className="text-xs text-gray-500">
                        {headline}{plan && f.your_cost != null ? " you pay" : plan ? "" : " median"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCompareFacility(f)}
                      className="shrink-0 text-gray-500 hover:text-gray-700"
                      title="Remove"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {facility && compareProviders.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 border-t border-gray-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
          <div className="container mx-auto px-6 py-3 max-w-7xl">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                <Scale className="h-4 w-4" /> Comparing {compareProviders.length} of {MAX_COMPARE}
              </p>
              <button
                type="button"
                onClick={() => setCompareProviders([])}
                className="text-xs text-gray-500 hover:text-gray-800"
              >
                Clear
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto">
              {compareProviders.map(p => (
                <div
                  key={`${p.npi}-${p.component}-${p.median_rate}`}
                  className="flex items-center gap-2 shrink-0 rounded-lg border border-gray-200 bg-gray-50 pl-3 pr-2 py-2 min-w-[220px]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{p.provider_name}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {p.specialty ?? EVIDENCE_SHORT[p.evidence]} · {formatPrice(p.median_rate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCompareProvider(p)}
                    className="shrink-0 text-gray-500 hover:text-gray-700"
                    title="Remove"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Quality & Safety — real CMS HCAHPS survey results and safety
          measures, not a rating anyone here invented. See
          getFacilityQuality() in lib/starkwell.ts for the source. */}
      <Dialog open={!!qualityFacility} onOpenChange={open => { if (!open) setQualityFacility(null); }}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {qualityFacility ? facilityLabel(qualityFacility) : "Quality & safety"}
            </DialogTitle>
            <DialogDescription>
              From CMS's Hospital Compare survey — real patient responses and
              outcome data, not a rating built for this site.
            </DialogDescription>
          </DialogHeader>

          {qualityLoading && (
            <p className="text-sm text-gray-500 py-4">Loading…</p>
          )}

          {!qualityLoading && qualityMeasures.length === 0 && (
            <p className="text-sm text-gray-500 py-4">
              CMS hasn&rsquo;t published quality data for this location.
            </p>
          )}

          {!qualityLoading && qualityMeasures.length > 0 && (() => {
            const experience = qualityMeasures.filter(
              m => PATIENT_EXPERIENCE_MEASURES.has(m.measure_id));
            const complications = qualityMeasures.filter(
              m => m.kind === "complication");
            return (
              <div className="space-y-6">
                {experience.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-1">
                      Patient experience
                    </h3>
                    {qualityFacility?.patient_star != null && (
                      <p className="flex items-center gap-1 text-sm text-gray-700 mb-2">
                        <Star className="h-3.5 w-3.5 text-amber-500" />
                        {qualityFacility.patient_star}/5 overall
                        {qualityFacility.surveys != null && ` (${qualityFacility.surveys} surveys)`}
                      </p>
                    )}
                    <div className="space-y-2">
                      {experience.map(m => (
                        <div key={m.measure_id} className="flex items-center justify-between gap-3">
                          <span className="text-sm text-gray-700">
                            {PATIENT_EXPERIENCE_LABELS[m.measure_id] ?? m.measure_name}
                          </span>
                          {m.score != null ? (
                            <span className="text-sm font-medium text-gray-900 shrink-0">
                              {m.score}%
                            </span>
                          ) : (
                            <span className="text-xs text-gray-500 shrink-0">not enough surveys</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {complications.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-2">
                      Safety & complications
                    </h3>
                    {/* CMS's own vs_national framing leads, not the raw rate —
                        a bare "11.1" means nothing without knowing what's
                        normal, but "no different than the national rate" does. */}
                    <div className="space-y-2">
                      {complications.map(m => (
                        <div key={m.measure_id} className="flex items-center justify-between gap-3">
                          <span className="text-sm text-gray-700">{m.measure_name}</span>
                          <span className={`text-xs shrink-0 ${
                            m.vs_national?.startsWith("Better") ? "text-emerald-700"
                              : m.vs_national?.startsWith("Worse") ? "text-red-700"
                              : "text-gray-500"}`}
                          >
                            {m.vs_national ?? "not enough cases"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
