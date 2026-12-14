/**
 * Starkwell data access.
 *
 * The one module the UI talks to for pricing. Components must not call fetch()
 * for price data directly — when this moves from the local API to Supabase or a
 * hosted endpoint, only this file changes.
 *
 * ORDERING IS NOT A UI CONCERN. The server returns providers already ranked by
 * evidence then price, and the UI must render them in the order received.
 * Re-sorting a result set by price in a component reintroduces the exact bug
 * this layer exists to prevent: a negotiated rate proves a provider is IN
 * NETWORK for a code, not that they PERFORM it, so sorting "MRI - knee" by
 * price alone floats a lactation consultancy to the top at $48 while real
 * radiologists sit at $216+. See api/serving_api.py for the full explanation.
 */

const BASE = "/serving";

/** Why we believe this provider performs this service, best first. */
export type Evidence = "performed" | "peer" | "peer_family" | "unknown";

/** Human-facing label for the evidence ladder. Use this, never the raw enum. */
export const EVIDENCE_LABEL: Record<Evidence, string> = {
  performed: "Known to perform this",
  peer: "Same specialty performs this",
  peer_family: "Related specialty performs this",
  unknown: "In network — not confirmed to perform this",
};

/**
 * Geocode quality. A centroid grade renders as a confident pin in a place the
 * provider may not be, so it must never drive a distance or "nearest" ranking.
 *
 * TWO VOCABULARIES EXIST and both must be handled. The serving slice emits
 * lowercase `exact` / `approximate`; providers.parquet carries the geocoder's
 * own labels (`Exact`, `Non_Exact`, `No_Match`, and `Geocodio_*` from the
 * Geocodio backfill). Matching only the capitalised set marked all 29,844
 * precise providers as approximate and put "· approximate location" on every
 * row on the page. Compare case-insensitively against both.
 */
export type LocationGrade = string;

const PRECISE = new Set([
  "exact", "geocodio_exact", "geocodio_approx", "approximate_street",
]);

export function isPreciseLocation(g: LocationGrade | null | undefined): boolean {
  return g ? PRECISE.has(g.toLowerCase()) : false;
}

export interface Service {
  service_key: string;
  display_name: string;
  category: string;
  providers: number;
  /** What `providers` counts. "matched": providers with Medicare billing history
   *  or a fitting specialty. "all": too little evidence to tell who performs it,
   *  so it is everyone with a rate on file. Never call an "all" count "matching". */
  providers_basis?: "matched" | "all";
  typical_price: number | null;
  /** 5th/95th percentile — the "typical price range" shown by default. */
  low_price: number | null;
  high_price: number | null;
  /** True min/max, including rare outlier rates (e.g. $0.01 blanket-contract
   *  placeholders). Not the headline number, but never hidden — see
   *  low_price/high_price above for why the two differ. */
  low_price_full: number | null;
  high_price_full: number | null;
}

export interface ProviderPrice {
  npi: string;
  provider_name: string;
  address: string | null;
  city: string | null;
  zip: string | null;
  lat: number | null;
  lng: number | null;
  location_grade: LocationGrade | null;
  median_rate: number;
  min_rate: number | null;
  max_rate: number | null;
  medicare_allowed: number | null;
  pct_of_medicare: number | null;
  n_payers: number;
  obs_count: number;
  /** Billing component: "global" (whole service), "professional" (read/interpretation only), "facility". */
  component: string | null;
  evidence: Evidence;
  evidence_rank: number;
  /** True when this row is the service's headline component and so price-comparable. */
  is_primary: boolean;
  /** From the provider's own NUCC taxonomy code, e.g. "Orthopaedic Surgery Physician". Null if unresolved. */
  specialty: string | null;
}

/**
 * A place, grouped by street address rather than by organisation NPI.
 *
 * Insurers contract with individual physicians, so organisation NPIs hold only
 * 1.8% of like-for-like knee-MRI providers — grouping on them would discard
 * almost everything. Address grouping keeps every row and reconstructs the real
 * campuses.
 *
 * `facility_name` is null unless the address matched the CMS facility list
 * exactly. Render the address when it is null; never substitute a nearby
 * organisation's name, which would label Utah Valley Hospital "Kirk W Leininger".
 */
export interface Facility {
  address: string;
  city: string;
  /** Stable ID for this physical location, derived from its own
   *  address+city — unlike facility_id, every location has one, not just
   *  the ~1% of CMS-tracked hospitals. Pass it to getFacilityReviews()/
   *  submitFacilityReview(). */
  facility_key: string;
  /** CMS-verified facility name, from an exact address match. Null otherwise. */
  facility_name: string | null;
  /** Health system agreed by >=70% of organisations at this address, from a
   *  curated list of known Utah systems. */
  system: string | null;
  /** The specific organisation name, either from >=70% agreement among
   *  organisations at this address (name_source "org"), or from a single
   *  organisation NPI corroborated by a phone-number match against an
   *  independent individual-provider record (name_source "org_verified",
   *  lower confidence — see facilityLabel). */
  org: string | null;
  /** How the name was established — governs how much the UI should assert it. */
  name_source: "cms" | "system" | "org" | "org_verified" | null;
  /** CMS overall star rating, only for CMS-named facilities. */
  rating: string | null;
  facility_kind: string | null;
  /** CMS Certification Number. Only the 102 tracked hospitals/ASCs have one —
   *  pass it to getFacilityQuality() for the fuller HCAHPS/safety picture. */
  facility_id: string | null;
  /** HCAHPS patient-experience star rating (1-5) — a different CMS survey
   *  from `rating` above, so it travels separately. Null below CMS's
   *  reporting threshold, same as `rating`. */
  patient_star: number | null;
  /** How many patients the patient_star rating is based on. */
  surveys: number | null;
  providers: number;
  /** Median across the location. NOT the minimum — one cheap physician at a
   *  496-provider campus is not the price of going there. */
  median_price: number;
  /** 5th/95th percentile — the "typical price range" shown by default. */
  low_price: number;
  high_price: number;
  /** True min/max, including rare outlier rates. Not the headline, never
   *  hidden — see the Service interface above for the full explanation. */
  low_price_full: number;
  high_price_full: number;
  pct_of_medicare: number | null;
  best_evidence_rank: number;
  /** Providers at this location who billed Medicare for the service or match its specialty. */
  confirmed_providers?: number;
  /** A mental-health clinic that an insurer contract lists for a physical service, with nobody
   *  there confirmed to perform it. Labelled and sorted last, never hidden. */
  mental_health_clinic?: boolean;
  lat: number | null;
  lng: number | null;
  location_grade: LocationGrade | null;
  /** Straight-line miles from the patient's location. Null unless both the
   *  caller supplied near_lat/near_lng AND location_grade is "exact" — an
   *  "approximate" row's coordinate is a geocoded area centroid, not a real
   *  point, so it never gets a distance that would look precise and isn't. */
  distance_miles: number | null;

  // Present only when a plan was supplied.
  /** The plan's own network rate here. Null when the network lists nothing. */
  network_rate?: number | null;
  /** What the member pays after deductible and cost sharing. */
  your_cost?: number | null;
  network?: string | null;
  /** "in_network" | "not_published" — the latter is a warning, not a price. */
  network_coverage?: string | null;
}

export async function getFacilities(
  serviceKey: string,
  opts: {
    city?: string; namedOnly?: boolean; limit?: number;
    /** Price every location for this plan. */
    planId?: string;
    /** How much deductible is left. Defaults to the plan's full deductible. */
    deductibleRemaining?: number;
    /** Patient's location, for distance_miles. Sorts results by distance
     *  unless a plan is also selected (your_cost takes priority then). */
    nearLat?: number;
    nearLng?: number;
  } = {},
): Promise<Facility[]> {
  const r = await get<{ results: Facility[] }>(
    `/services/${encodeURIComponent(serviceKey)}/facilities`,
    {
      city: opts.city, named_only: opts.namedOnly, limit: opts.limit ?? 25,
      plan_id: opts.planId,
      deductible_remaining: opts.deductibleRemaining,
      near_lat: opts.nearLat, near_lng: opts.nearLng,
    },
  );
  return r.results;
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
}

/**
 * Label for a place, strongest evidence first:
 *   cms           "MCKAY-DEE HOSPITAL"                exact CMS address match
 *   system        "University of Utah Health, Provo"  >=70% of orgs agree on
 *                                                      a known multi-location
 *                                                      chain
 *   org           "Riverwoods Urgent Care Center LC"   >=70% agree on one
 *                                                      organisation not in
 *                                                      that curated chain list
 *   org_verified  "Likely: Example Clinic LLC"         one organisation NPI,
 *                                                      corroborated by a
 *                                                      phone match against an
 *                                                      independent record —
 *                                                      real evidence, but
 *                                                      thinner than the tiers
 *                                                      above, so it says so
 *   none          "4403 HARRISON BLVD"                no agreement — address
 *
 * The fallback is the address, never a nearby organisation's name. A shared
 * campus (Intermountain and University of Utah both at 100 Mario Capecchi Dr)
 * and a medical office building of unrelated practices both land here, and in
 * both cases the address is the only true answer.
 */
export function facilityLabel(f: Facility): string {
  if (f.facility_name) return f.facility_name;
  if (f.system) return `${f.system}, ${titleCase(f.city)}`;
  if (f.org) return f.name_source === "org_verified"
    ? `Likely: ${titleCase(f.org)}`
    : titleCase(f.org);
  return f.address;
}

/** A Google Maps search for this facility — not a link to a specific,
 *  pre-matched listing (see the facility_key/reviews work above for why we
 *  deliberately don't attempt that kind of exact matching yet: ~11,800
 *  distinct locations and no reliable free way to resolve each one to a
 *  single Google place). This just hands Google the same name+address a
 *  person would type themselves; Google's own search picks the listing,
 *  same as if the visitor searched directly. No API key, no account, no
 *  cost — this is a plain, documented Google Maps URL, not a billed API. */
export function googleMapsSearchUrl(f: Facility): string {
  // facilityLabel() can return UI-only text ("Likely: ...") that would
  // pollute the search — same name priority, but the clean underlying
  // value each time.
  const name = f.facility_name || f.system || f.org || null;
  const query = name ? `${name} ${f.address} ${f.city} UT` : `${f.address} ${f.city} UT`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** A selectable insurance plan, from the CMS marketplace filings. */
export interface Plan {
  plan_id: string;
  payer_key: string;
  issuer: string;
  plan_name: string;
  metal: string | null;
  plan_type: string | null;
  hsa_eligible: string | boolean | null;
  deductible: number | null;
  moop: number | null;
}

export async function listPlans(payer?: string): Promise<Plan[]> {
  const r = await get<{ results: Plan[] }>("/plans", { payer });
  return r.results;
}

export function isHSA(p: Plan): boolean {
  return String(p.hsa_eligible ?? "").toLowerCase().startsWith("y")
      || p.hsa_eligible === true;
}

/**
 * Hospital cash price against the negotiated FACILITY rate at the same hospital.
 *
 * The component pairing is the whole point. A cash price is a facility charge;
 * compared against a global or professional rate it produces nonsense (one
 * service showed "$306 cash vs $8 insured" because $8 was a physician fee).
 * The API pairs it only with `component = 'facility'`.
 *
 * Cash is NOT reliably cheaper: measured across 1,467 like-for-like pairs the
 * median is 1.54x the negotiated rate, and cash wins in only 26% of cases —
 * though when it wins it can win by 10x. Never present it as "the cheaper way".
 */
export interface CashPrice {
  hospital: string;
  city: string | null;
  address: string;
  cash_price: number;
  list_price: number | null;
  facility_rate: number;
  providers: number;
  ratio: number;
}

export async function getCashPrices(serviceKey: string): Promise<CashPrice[]> {
  try {
    const r = await get<{ results: CashPrice[] }>(
      `/services/${encodeURIComponent(serviceKey)}/cash`, { limit: 100 });
    return r.results;
  } catch {
    // 404 simply means no hospital publishes a cash price for this service —
    // true for most of the 166, and not an error worth surfacing.
    return [];
  }
}

/**
 * One CMS HCAHPS/safety measure for a facility. Real federal survey data —
 * `kind: "patient_experience"` is the review-like half (nurse/doctor
 * communication, cleanliness, "would recommend"); `kind: "complication"` is
 * mortality/complication rates, each already framed by CMS as better/worse/
 * no different than the national rate. `score` is null when CMS suppressed
 * it for too few cases — show that honestly, don't hide the row.
 */
export interface QualityMeasure {
  kind: "patient_experience" | "complication";
  measure_id: string;
  measure_name: string;
  score: number | null;
  vs_national: string | null;
}

export async function getFacilityQuality(facilityId: string): Promise<QualityMeasure[]> {
  try {
    const r = await get<{ results: QualityMeasure[] }>(
      `/facilities/${encodeURIComponent(facilityId)}/quality`);
    return r.results;
  } catch {
    // 404/503 means no CMS quality data for this facility — true for most
    // physician offices (only the 102 tracked hospitals/ASCs have any),
    // not an error worth surfacing.
    return [];
  }
}

/** One review, tagged by where it came from. "starkwell" is written by a
 *  site visitor through submitFacilityReview() below; other sources (e.g.
 *  "google", once that's built) are pulled in separately — never averaged
 *  together with Starkwell's own, always shown and labeled apart. */
export interface Review {
  source: string;
  rating: number;
  comment: string | null;
  author_name: string | null;
  created_at: string;
  /** A public reply from the practice that claimed this location, if any. */
  reply_text?: string | null;
  reply_at?: string | null;
}

export interface ReviewSourceSummary {
  average: number;
  count: number;
}

export interface FacilityReviews {
  facility_key: string;
  /** Keyed by source ("starkwell", eventually "google", …) — absent key
   *  means zero reviews from that source, not a zero rating. */
  sources: Record<string, ReviewSourceSummary>;
  reviews: Review[];
}

export async function getFacilityReviews(facilityKey: string): Promise<FacilityReviews> {
  return get<FacilityReviews>(`/facilities/${encodeURIComponent(facilityKey)}/reviews`);
}

export interface FacilityServiceRow {
  service_key: string;
  display_name: string;
  category: string;
  providers: number;
  median_price: number;
}

export interface FacilityProfile {
  facility_key: string;
  address: string;
  city: string;
  facility_name: string | null;
  rating: string | null;
  facility_kind: string | null;
  facility_id: string | null;
  patient_star: number | null;
  surveys: number | null;
  services: FacilityServiceRow[];
}

/** Every priced procedure at ONE address — the reverse of getFacilities(),
 *  which goes service -> facilities. address/city must be the exact values
 *  a Facility object already carried (they're what facility_key was derived
 *  from); the backend checks that pairing and 400s on a mismatch rather than
 *  silently showing the wrong place's prices. */
export async function getFacilityProfile(
  facilityKey: string, address: string, city: string,
): Promise<FacilityProfile> {
  return get<FacilityProfile>(`/facilities/${encodeURIComponent(facilityKey)}/services`, { address, city });
}

/** Posts a Starkwell-authored review. Open to any visitor — there's no
 *  account system anywhere on this site — so the only real safeguard is
 *  the server's own rate limit (a 429 here means "try again later", not a
 *  bug). Throws with the server's own message on rejection (429 for the
 *  rate limit, 422 for an out-of-range rating). */
export async function submitFacilityReview(facilityKey: string, review: {
  rating: number;
  comment?: string;
  author_name?: string;
}): Promise<void> {
  const res = await fetch(`${BASE}/facilities/${encodeURIComponent(facilityKey)}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(review),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${detail ? ` — ${detail.slice(0, 160)}` : ""}`);
  }
}

export interface Category {
  category: string;
  services: number;
  providers: number;
}

/**
 * "Specialist" isn't one backend category — it's a hand-picked spread across
 * the named specialties plus the catch-all "Specialty" (general specialist
 * office visits). Shared between Home's tile and the dashboard's sidebar link
 * so the two don't quietly drift apart.
 */
export const SPECIALIST_CATEGORIES = [
  "Cardiology", "Neurology", "Pulmonology", "ENT", "Audiology",
  "Endocrinology", "Allergy", "Sleep medicine", "Specialty",
];

/**
 * Bone/joint/spine care — there's no "Orthopedics" category in the backend
 * (these split across Imaging and Procedure), so this is a curated keys
 * list: musculoskeletal imaging plus musculoskeletal procedures, same
 * approach as ELECTIVE_SURGERY_KEYS below.
 */
export const ORTHOPEDICS_KEYS = [
  "xray_ankle_foot", "xray_hand_wrist", "xray_knee", "xray_shoulder",
  "xray_hip", "dexa_bone_density", "ct_spine", "mri_knee", "mri_shoulder",
  "carpal_tunnel_release", "shoulder_arthroscopy", "lumbar_spinal_fusion",
  "knee_arthroscopy", "orthopedic_hardware_removal", "shoulder_replacement",
  "hip_replacement", "knee_replacement", "hammertoe_correction",
  "joint_injection", "cervical_spinal_fusion", "si_joint_injection",
  "trigger_finger_release", "lumbar_laminectomy",
];

/**
 * True operative/implant/replacement procedures only — deliberately excludes
 * diagnostic scopes, injections, biopsies, and catheter-based ablations/PCI
 * so this matches what a patient would actually call "surgery".
 */
export const ELECTIVE_SURGERY_KEYS = [
  "blepharoplasty", "breast_lump_excision", "cabg", "carpal_tunnel_release",
  "cataract_surgery", "cervical_spinal_fusion", "gallbladder_removal",
  "hammertoe_correction", "hernia_repair", "hip_replacement",
  "knee_arthroscopy", "knee_replacement", "lumbar_laminectomy",
  "lumbar_spinal_fusion", "mohs_surgery", "orthopedic_hardware_removal",
  "pacemaker_insertion", "robotic_prostatectomy", "shoulder_arthroscopy",
  "shoulder_replacement", "skin_cancer_excision",
  "spinal_cord_stimulator_implant", "tavr", "tonsillectomy",
  "trigger_finger_release", "turbinate_reduction",
  "turp_prostate_resection", "vasectomy", "vitrectomy",
  "watchman_laa_closure", "eyelid_ptosis_repair",
];

async function get<T>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v !== undefined && v !== "") qs.set(k, String(v));
  }
  const url = `${BASE}${path}${qs.toString() ? `?${qs}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${detail ? ` — ${detail.slice(0, 160)}` : ""}`);
  }
  return res.json() as Promise<T>;
}

/** Procedure-first search — the product's entry point. */
interface ServicesSearchOpts {
  category?: string;
  /** Matches ANY of these categories — for a browse grouping that spans
   *  several real categories (e.g. Home's "Specialist" tile). */
  categories?: string[];
  /** Exact service_key list — for a hand-curated set that doesn't map to
   *  any single category (e.g. "Elective Surgery"). */
  keys?: string[];
  limit?: number;
}

async function _searchServicesRaw(
  query: string,
  opts: ServicesSearchOpts,
): Promise<{ results: Service[]; search_token?: string }> {
  return get<{ results: Service[]; search_token?: string }>("/services", {
    q: query, category: opts.category, limit: opts.limit ?? 30,
    categories: opts.categories?.join(","),
    keys: opts.keys?.join(","),
  });
}

export async function searchServices(query: string, opts: ServicesSearchOpts = {}): Promise<Service[]> {
  const r = await _searchServicesRaw(query, opts);
  return r.results;
}

/** Same call as searchServices(), but also surfaces the one-time token the
 *  server hands back on a genuine zero-result miss (see api/serving_api.py's
 *  _issue_zero_result_token) — aiSearchServices() below needs it to prove a
 *  real search just failed before the (costly, LLM-backed) fallback runs.
 *  `searchToken` is null whenever there were real results, since there's
 *  nothing to fall back from. */
export async function searchServicesWithToken(
  query: string,
  opts: ServicesSearchOpts = {},
): Promise<{ results: Service[]; searchToken: string | null }> {
  const r = await _searchServicesRaw(query, opts);
  return { results: r.results, searchToken: r.search_token ?? null };
}

/** Fallback for when searchServices() above already came back empty. Sends
 *  a free-text description to the AI-matching endpoint, which only ever
 *  returns real, priced catalog entries — never raw model text — so the
 *  result here is a Service[] exactly like searchServices(), safe to render
 *  with the same cards. `enabled: false` means no API key is configured on
 *  the server; `error` is set (results empty) if the AI call itself failed —
 *  both are normal, expected outcomes to show a plain message for, not
 *  something to throw on.
 *
 *  `searchToken` must be the token from the searchServicesWithToken() call
 *  that just returned zero results — the server rejects the request
 *  (403) without one, so this can't be called cold. */
export async function aiSearchServices(description: string, searchToken: string): Promise<{
  results: Service[];
  enabled: boolean;
  error: string | null;
}> {
  const res = await fetch(`${BASE}/services/ai-search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: description, search_token: searchToken }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${detail ? ` — ${detail.slice(0, 160)}` : ""}`);
  }
  return res.json();
}

export async function listCategories(): Promise<Category[]> {
  const r = await get<{ categories: Category[] }>("/categories");
  return r.categories;
}

/**
 * Providers for a service, already ranked by evidence then price.
 * Render in the order returned.
 */
/**
 * "recommended" leads with evidence then price and is the default.
 * The price sorts answer a direct "cheapest first" question — the UI must keep
 * the evidence badge visible when they are used.
 */
export type ProviderSort = "recommended" | "price_asc" | "price_desc";

export const SORT_LABEL: Record<ProviderSort, string> = {
  recommended: "Recommended",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
};

export async function getProviders(
  serviceKey: string,
  opts: {
    city?: string;
    /** Drill down into one location returned by getFacilities. */
    address?: string;
    maxPrice?: number; trustedOnly?: boolean;
    /** Defaults to true: show one billing component so prices are like-for-like. */
    comparableOnly?: boolean;
    sort?: ProviderSort;
    limit?: number;
  } = {},
): Promise<{ display_name: string; results: ProviderPrice[] }> {
  return get(`/services/${encodeURIComponent(serviceKey)}/providers`, {
    city: opts.city,
    address: opts.address,
    max_price: opts.maxPrice,
    trusted_only: opts.trustedOnly,
    comparable_only: opts.comparableOnly ?? true,
    sort: opts.sort ?? "recommended",
    limit: opts.limit ?? 25,
  });
}

export async function getProvider(npi: string) {
  return get<{
    npi: string; provider_name: string; address: string | null; city: string | null;
    zip: string | null; lat: number | null; lng: number | null;
    location_grade: LocationGrade | null;
    services: Array<{
      service_key: string; display_name: string; category: string;
      median_rate: number; pct_of_medicare: number | null;
      n_payers: number; evidence: Evidence; evidence_rank: number;
    }>;
  }>(`/providers/${encodeURIComponent(npi)}`);
}

export async function health() {
  return get<{ ok: boolean; n: number; providers: number; services: number; slice: string }>("/health");
}

export function formatPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `$${Math.round(n).toLocaleString()}`;
}

/**
 * Provider ACCOUNT auth (a clinic logging into its own Starkwell account) —
 * not to be confused with getProvider()/getProviders() above, which look up
 * a medical provider's NPI in the public pricing dataset. Real signup/login
 * with a real hashed password on the server, but there is no email sending
 * configured anywhere in this project yet, so there is no email-verification
 * step and no self-service "forgot password" — see api/serving_api.py.
 */

export interface ProviderAccount {
  id: number;
  practice_name: string;
  contact_name: string;
  email: string;
  phone: string | null;
  npi: string | null;
  specialty: string | null;
  city: string | null;
  state: string | null;
  created_at: string;
}

const PROVIDER_TOKEN_KEY = "starkwell_provider_token";

export function getProviderAuthToken(): string | null {
  try {
    return localStorage.getItem(PROVIDER_TOKEN_KEY);
  } catch {
    return null;
  }
}

function setProviderAuthToken(token: string): void {
  try {
    localStorage.setItem(PROVIDER_TOKEN_KEY, token);
  } catch {
    // Private-browsing/blocked storage: the session just won't persist across reloads.
  }
}

export function clearProviderAuthToken(): void {
  try {
    localStorage.removeItem(PROVIDER_TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function readErrorDetail(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed?.detail === "string") return parsed.detail;
  } catch {
    // not JSON — fall through to raw text
  }
  return text || `${res.status} ${res.statusText}`;
}

interface ProviderAuthResult {
  token: string;
  practice_name: string;
  contact_name: string;
  email: string;
}

export async function signupProviderAccount(data: {
  practice_name: string;
  contact_name: string;
  email: string;
  // Collected by ProviderSignup since 2026-10-07 (HTTPS is live). 8+ characters;
  // the server stores only a salted PBKDF2 hash.
  password?: string;
  phone?: string;
  npi?: string;
  specialty?: string;
  city?: string;
  state?: string;
  message?: string;
}): Promise<ProviderAuthResult> {
  const res = await fetch(`${BASE}/provider-signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  const result: ProviderAuthResult = await res.json();
  setProviderAuthToken(result.token);
  return result;
}

export async function loginProviderAccount(email: string, password: string): Promise<ProviderAuthResult> {
  const res = await fetch(`${BASE}/provider-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  const result: ProviderAuthResult = await res.json();
  setProviderAuthToken(result.token);
  return result;
}

/** Returns null when signed out or the session has expired — never throws for that case. */
export async function getCurrentProviderAccount(): Promise<ProviderAccount | null> {
  const token = getProviderAuthToken();
  if (!token) return null;
  const res = await fetch(`${BASE}/provider/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    clearProviderAuthToken();
    return null;
  }
  if (!res.ok) throw new Error(await readErrorDetail(res));
  return res.json();
}

export async function logoutProviderAccount(): Promise<void> {
  const token = getProviderAuthToken();
  clearProviderAuthToken();
  if (!token) return;
  await fetch(`${BASE}/provider/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {
    // Best-effort server-side session cleanup — the client-side token is already cleared either way.
  });
}

function _authHeaders(): Record<string, string> {
  const token = getProviderAuthToken();
  if (!token) throw new Error("Not signed in.");
  return { Authorization: `Bearer ${token}` };
}

export interface FacilityMatch {
  address: string;
  city: string;
  facility_key: string;
}

/** Address search over real pricing data, signed-in providers only — see
 *  api/serving_api.py's provider_facility_search for why this searches
 *  address text rather than a business name (facility_key is derived from
 *  address+city, and almost no real location has a name on file). */
export async function searchMyFacility(query: string): Promise<FacilityMatch[]> {
  const res = await fetch(`${BASE}/provider/facility-search?q=${encodeURIComponent(query)}`, {
    headers: _authHeaders(),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  const r: { results: FacilityMatch[] } = await res.json();
  return r.results;
}

export async function claimListing(facility: FacilityMatch, facilityLabel: string): Promise<void> {
  const res = await fetch(`${BASE}/provider/listings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify({
      facility_key: facility.facility_key,
      facility_label: facilityLabel,
      address: facility.address,
      city: facility.city,
    }),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export interface ClaimedListing {
  facility_key: string;
  facility_label: string;
  address: string;
  city: string;
  description: string | null;
  claimed_at: string;
  /** A claim is private until it is approved (see claim review in api/serving_api.py). */
  status: ClaimStatus;
  /** The reviewer's note, shown when a claim was not approved. */
  review_note: string | null;
  /** Details the practice writes for its public page (shown once the claim is approved). */
  phone: string | null;
  website: string | null;
  hours: string | null;
  insurance_note: string | null;
}

export type ListingDetails = Partial<{
  description: string;
  phone: string;
  website: string;
  hours: string;
  insurance_note: string;
}>;

export type ClaimStatus = "pending" | "approved" | "rejected";

export async function getMyListings(): Promise<ClaimedListing[]> {
  const res = await fetch(`${BASE}/provider/listings`, { headers: _authHeaders() });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  const r: { listings: ClaimedListing[] } = await res.json();
  return r.listings;
}

/** Only the fields you pass are changed; an empty string clears a field. */
export async function updateListing(facilityKey: string, fields: ListingDetails): Promise<void> {
  const res = await fetch(`${BASE}/provider/listings/${encodeURIComponent(facilityKey)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify(fields),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export async function unclaimListing(facilityKey: string): Promise<void> {
  const res = await fetch(`${BASE}/provider/listings/${encodeURIComponent(facilityKey)}`, {
    method: "DELETE",
    headers: _authHeaders(),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export interface PublicListingClaim {
  facility_label: string;
  description: string | null;
  practice_name: string;
  phone: string | null;
  website: string | null;
  hours: string | null;
  insurance_note: string | null;
}

export interface PublicListing {
  claims: PublicListingClaim[];
  /** Whether the server is accepting online appointment requests at all.
   *  Off until claims are verified and the site is https — see
   *  APPOINTMENT_REQUESTS_ENABLED in api/serving_api.py. When false, show
   *  <AppointmentRequestsNotLive /> instead of the request form. */
  appointmentRequestsEnabled: boolean;
}

/** Public, no auth — what a patient's facility card reads to show a claimed
 *  description alongside the real pricing data. */
export async function getPublicListing(facilityKey: string): Promise<PublicListing> {
  const r = await get<{ claims: PublicListingClaim[]; appointment_requests_enabled?: boolean }>(
    `/facilities/${encodeURIComponent(facilityKey)}/listing`
  );
  return { claims: r.claims, appointmentRequestsEnabled: r.appointment_requests_enabled === true };
}

export interface AppointmentRequestInput {
  patient_name: string;
  contact: string;
  message?: string;
}

/** Public, no auth — only works for a facility a provider has actually
 *  claimed (see request_appointment in api/serving_api.py); the caller
 *  should only show this action when getPublicListing() returned a claim. */
export async function requestAppointment(facilityKey: string, input: AppointmentRequestInput): Promise<void> {
  const res = await fetch(`${BASE}/facilities/${encodeURIComponent(facilityKey)}/request-appointment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export interface AppointmentRequest {
  id: number;
  facility_key: string;
  facility_label: string;
  address: string;
  city: string;
  patient_name: string;
  contact: string;
  message: string | null;
  status: "new" | "contacted";
  created_at: string;
}

export async function getAppointmentRequests(): Promise<{ requests: AppointmentRequest[]; enabled: boolean }> {
  const res = await fetch(`${BASE}/provider/appointment-requests`, { headers: _authHeaders() });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  const r: { requests: AppointmentRequest[]; enabled?: boolean } = await res.json();
  return { requests: r.requests, enabled: r.enabled === true };
}

export async function setAppointmentRequestStatus(id: number, status: "new" | "contacted"): Promise<void> {
  const res = await fetch(`${BASE}/provider/appointment-requests/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

/** Whole hospital-stay bundle pricing (MS-DRG) — "how much will my whole
 *  stay cost", not just one line item. Real negotiated commercial rates,
 *  same insurer files as everything else on the site; see
 *  build_hospital_stays.py for exactly how these were validated. */
export interface HospitalStaySummary {
  drg_code: number;
  drg_desc: string;
  friendly_name: string;
  facility_count: number;
  statewide_median_rate: number;
}

export async function searchHospitalStays(query?: string): Promise<HospitalStaySummary[]> {
  const r = await get<{ results: HospitalStaySummary[] }>("/hospital-stays", { q: query });
  return r.results;
}

export interface HospitalStayFacility {
  npi: string;
  facility_name: string;
  /** True when facility_name is CMS's own verified hospital name (an
   *  address-matched join to facility_dim.parquet), not just the raw NPI
   *  registry business name. */
  cms_verified: boolean;
  city: string;
  n_observations: number;
  low_rate: number;
  median_rate: number;
  high_rate: number;
  /** CMS overall hospital star rating, "1"-"5" — only present when
   *  cms_verified is true. */
  overall_rating: string | null;
  /** HCAHPS patient-experience star, 1-5 — only present when cms_verified. */
  patient_star: number | null;
  birthing_friendly: boolean;
}

export interface HospitalStayDetail {
  drg_code: number;
  drg_desc: string;
  friendly_name: string;
  medicare_avg_paid: number | null;
  facility_count: number;
  facilities: HospitalStayFacility[];
}

export async function getHospitalStay(drgCode: number): Promise<HospitalStayDetail> {
  return get<HospitalStayDetail>(`/hospital-stays/${drgCode}`);
}

/**
 * "What does Cost Plus Drugs charge for this?" — NOT a Utah pharmacy
 * comparison. The commercial insurer data that powers every other price on
 * this site was checked first and has zero real pharmacies in it (see
 * DRUG_PRICES's comment in serving_api.py) — insurer price-transparency
 * files cover medical claims, not pharmacy-benefit claims. This instead
 * surfaces Cost Plus Drugs' own published mail-order cash prices: real,
 * current, and verifiable (every result links to their own page), but ONE
 * specific pharmacy's price, not a market comparison. Every surface
 * rendering this data must make that single-source nature obvious, not
 * imply "shop around Utah pharmacies" the way PriceSearch/HospitalStays do.
 */
export interface DrugSummary {
  drug_name: string;
  min_price: number;
  variant_count: number;
}

/** Raw row shape /api/drugs' "costplus" array returns — one per
 *  (drug_name, dosage_form), not yet grouped into a per-drug summary. Also
 *  used directly by Utah Hub's medication search, which wants this exact
 *  granularity rather than DrugSummary's rollup. */
export interface CostPlusVariant {
  drug_name: string;
  dosage_form: string;
  min_price: number;
  max_price: number;
  url: string;
}

/** CMS's National Average Drug Acquisition Cost — a national wholesale
 *  benchmark, not a retail price. See /api/drugs' docstring. */
export interface NadacReference {
  ndc_description: string;
  nadac_per_unit: number;
  unit: string;
  otc: string;
}

export interface DrugSearchResponse {
  query: string;
  costplus: CostPlusVariant[];
  nadac: NadacReference[];
}

export async function searchDrugsRaw(query: string, limit = 20): Promise<DrugSearchResponse> {
  return get<DrugSearchResponse>("/drugs", { q: query, limit });
}

/** DrugPrices.tsx's list view wants one row per drug, not per strength —
 *  grouped here client-side from the same real costplus rows Utah Hub's
 *  search uses, rather than running two differently-shaped queries
 *  server-side for what's ultimately the same underlying data. */
export async function searchDrugs(query?: string): Promise<DrugSummary[]> {
  if (!query) return [];
  const { costplus } = await searchDrugsRaw(query, 100);
  const byName = new Map<string, { min: number; count: number }>();
  for (const v of costplus) {
    const cur = byName.get(v.drug_name);
    if (cur) { cur.min = Math.min(cur.min, v.min_price); cur.count += 1; }
    else byName.set(v.drug_name, { min: v.min_price, count: 1 });
  }
  return Array.from(byName.entries())
    .map(([drug_name, { min, count }]) => ({ drug_name, min_price: min, variant_count: count }))
    .sort((a, b) => a.drug_name.localeCompare(b.drug_name));
}

export interface DrugVariant {
  dosage_form: string;
  friendly_dosage_form: string;
  price: number;
  /** Direct link to Cost Plus Drugs' own page for this exact strength/form —
   *  always show this, so a visitor can confirm the real current price
   *  themselves rather than trusting a number from this snapshot. */
  url: string;
}

export interface DrugDetail {
  drug_name: string;
  variants: DrugVariant[];
}

export async function getDrug(drugName: string): Promise<DrugDetail> {
  return get<DrugDetail>("/drugs/detail", { name: drugName });
}

// ---- owner-only claim review (see api/serving_api.py, "claim review") ----

export interface AdminClaim {
  id: number;
  status: ClaimStatus;
  facility_key: string;
  facility_label: string;
  address: string;
  city: string;
  description: string | null;
  claimed_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  practice_name: string;
  contact_name: string;
  email: string;
  phone: string | null;
  npi: string | null;
  specialty: string | null;
  provider_city: string | null;
  provider_state: string | null;
  message: string | null;
  /** What the practice wrote for its public page (shown only once approved). */
  listing_phone: string | null;
  website: string | null;
  hours: string | null;
  insurance_note: string | null;
  updated_at: string | null;
  /** Phone numbers on file for the claimed address, to call and confirm. */
  published_phones: string[];
  /** What the NPI the claimant typed belongs to in the federal registry data. */
  npi_record: { name: string; address: string; city: string; state: string; phone: string | null; taxonomy_code: string | null } | null;
  npi_at_claimed_address: boolean;
}

export type AdminClaimCounts = Record<ClaimStatus, number>;

export async function adminListClaims(token: string, status: ClaimStatus | "all"): Promise<{ claims: AdminClaim[]; counts: AdminClaimCounts }> {
  const res = await fetch(`${BASE}/admin/claims?status=${status}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status} ${await readErrorDetail(res)}`);
  return res.json();
}

export async function adminDecideClaim(token: string, id: number, decision: ClaimStatus, note?: string): Promise<void> {
  const res = await fetch(`${BASE}/admin/claims/${id}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ decision, note: note?.trim() || undefined }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await readErrorDetail(res)}`);
}

// ---- practice account: edit details, change password ----

export async function updateMyAccount(fields: Partial<{ practice_name: string; contact_name: string; phone: string }>): Promise<void> {
  const res = await fetch(`${BASE}/provider/me`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify(fields),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export async function changeMyPassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await fetch(`${BASE}/provider/password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

// ---- reviews of a practice's own (approved) locations ----

export interface ProviderReview {
  id: number;
  facility_key: string;
  facility_label: string;
  rating: number;
  comment: string | null;
  author_name: string | null;
  created_at: string;
  reply_text: string | null;
  reply_at: string | null;
  flagged_at: string | null;
}

export interface ProviderReviewSummary {
  facility_key: string;
  facility_label: string;
  count: number;
  average: number | null;
}

export async function getMyReviews(): Promise<{ locations: ProviderReviewSummary[]; reviews: ProviderReview[] }> {
  const res = await fetch(`${BASE}/provider/reviews`, { headers: _authHeaders() });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  return res.json();
}

export async function replyToReview(id: number, text: string): Promise<void> {
  const res = await fetch(`${BASE}/provider/reviews/${id}/reply`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export async function deleteReviewReply(id: number): Promise<void> {
  const res = await fetch(`${BASE}/provider/reviews/${id}/reply`, { method: "DELETE", headers: _authHeaders() });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

export async function flagReview(id: number, reason: string): Promise<void> {
  const res = await fetch(`${BASE}/provider/reviews/${id}/flag`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ..._authHeaders() },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
}

// ---- owner-only review moderation (see api/serving_api.py) ----

export interface AdminReview {
  id: number;
  facility_key: string;
  location: string | null;
  rating: number;
  comment: string | null;
  author_name: string | null;
  created_at: string;
  reply_text: string | null;
  flagged_at: string | null;
  flag_reason: string | null;
  hidden: number;
}

export type AdminReviewView = "flagged" | "recent" | "hidden";
export type AdminReviewAction = "hide" | "restore" | "dismiss_flag";

export async function adminListReviews(token: string, view: AdminReviewView): Promise<{ reviews: AdminReview[]; counts: { flagged: number; hidden: number } }> {
  const res = await fetch(`${BASE}/admin/reviews?view=${view}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status} ${await readErrorDetail(res)}`);
  return res.json();
}

export async function adminDecideReview(token: string, id: number, action: AdminReviewAction): Promise<void> {
  const res = await fetch(`${BASE}/admin/reviews/${id}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await readErrorDetail(res)}`);
}
