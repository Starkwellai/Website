/**
 * What an HSA or FSA can pay for. Every entry is taken from an IRS publication, and `source` says
 * which one and which section, so each line can be checked against the original.
 *
 *   IRS Publication 502 (2025), "Medical and Dental Expenses" - the list of medical expenses.
 *     A health FSA covers expenses that "would generally qualify for the medical and dental
 *     expenses deduction" (Pub. 969), and an HSA covers "medical care" as defined in Code section
 *     213(d), the same definition Pub. 502 illustrates. So Pub. 502 is the item list.
 *   IRS Publication 969 (2025), "Health Savings Accounts and Other Tax-Favored Health Plans" - the
 *     rules that differ for HSAs and FSAs (over-the-counter medicine, long-term care, insurance
 *     premiums, who is covered, limits).
 *
 * Rules for editing:
 *  - Do not add an item unless an IRS publication names it or clearly covers it. Say which section.
 *  - HSA and FSA are rated separately because the IRS treats a few things differently
 *    (long-term care and insurance premiums above all).
 *  - Pub. 502 is a tax-deduction guide and says its list "doesn't include all possible medical
 *    expenses". Our wording must never say a plan WILL pay; a plan's own rules decide for an FSA.
 *  - When the IRS publishes new editions, re-read the whole file against them and update
 *    CHECKED_ON and EDITION.
 */

/** yes = qualifies; conditions = qualifies only when the stated condition is met;
 *  partial = only part of the cost qualifies; no = does not qualify. */
export type Eligibility = "yes" | "conditions" | "partial" | "no";

export type SpendCategory =
  | "Home care & aging"
  | "Equipment & supplies"
  | "Doctors & treatment"
  | "Mental health & addiction"
  | "Dental & vision"
  | "Medicines"
  | "Family & pregnancy"
  | "Insurance premiums"
  | "Travel to care"
  | "Not eligible";

export interface SpendItem {
  id: string;
  name: string;
  category: SpendCategory;
  /** Other words people use for this, for search. */
  also?: string[];
  hsa: Eligibility;
  fsa: Eligibility;
  /** One plain sentence: what is covered. */
  summary: string;
  /** What has to be true, in plain words. */
  condition?: string;
  /** A doctor's recommendation, diagnosis or statement is part of the IRS condition. */
  doctorNote?: boolean;
  /** Something that often trips people up, including where HSA and FSA differ. */
  watch?: string;
  source: { pub: "502" | "969"; section: string };
}

export const EDITION = "IRS Publications 502 and 969, 2025 editions";
export const CHECKED_ON = "December 16, 2026";

export const KEY_NUMBERS: { label: string; value: string; note: string; source: string }[] = [
  { label: "Health FSA, most you can set aside", value: "$3,300", note: "for tax years beginning in 2025", source: "Pub. 969, What's New" },
  { label: "Health FSA, most that can carry over", value: "$660", note: "only if your plan allows carryover; a plan cannot offer both carryover and a grace period", source: "Pub. 969, Balance in an FSA" },
  { label: "Health FSA, grace period", value: "up to 2½ months", note: "only if your plan offers it", source: "Pub. 969, Balance in an FSA" },
  { label: "HSA, most you can put in (2025)", value: "$4,300 self-only / $8,550 family", note: "plus $1,000 if you are 55 or older", source: "Pub. 969, Limit on Contributions" },
  { label: "HSA, most you can put in (2026)", value: "$4,400 self-only / $8,750 family", note: "plus $1,000 if you are 55 or older", source: "Pub. 969, Limit on Contributions" },
  { label: "HSA money used for something not on the list", value: "taxed, plus 20%", note: "the extra 20% does not apply after you turn 65, become disabled, or die", source: "Pub. 969, Additional tax" },
  { label: "Long-term care insurance premiums an HSA can pay (2025, per person, by age)", value: "$480 / $900 / $1,800 / $4,810 / $6,020", note: "age 40 or under / 41-50 / 51-60 / 61-70 / 71 and over", source: "Pub. 502, Long-Term Care" },
  { label: "Lodging while away for care", value: "up to $50 a night per person", note: "a parent traveling with a sick child can include $100 a night; meals are not included", source: "Pub. 502, Lodging" },
  { label: "Mileage driving to care (2025)", value: "21 cents a mile", note: "or actual gas and oil; parking and tolls are extra either way", source: "Pub. 502, Transportation" },
];

export const SPEND_ITEMS: SpendItem[] = [
  // ───────────────────────── Home care & aging ─────────────────────────
  {
    id: "home-nursing", name: "Nursing care at home", category: "Home care & aging",
    also: ["visiting nurse", "home health", "caregiver", "nurse at home"],
    hsa: "conditions", fsa: "conditions",
    summary: "Wages and other amounts you pay for nursing services, in your home or another care facility. The person does not have to be a nurse, as long as the services are of a kind a nurse generally does: giving medication, changing dressings, bathing and grooming the patient.",
    condition: "Only the nursing part counts. If the same person also cleans or cooks, the pay is split, and the household part does not qualify.",
    watch: "If this care is long-term care for a chronically ill person, a health FSA cannot pay for it (Pub. 969). Ask your plan how it treats home nursing before you pay.",
    source: { pub: "502", section: "Nursing Services" },
  },
  {
    id: "home-aide", name: "Home health aide or personal care attendant", category: "Home care & aging",
    also: ["personal care", "caregiver", "aide", "help bathing", "help dressing", "assisted living help"],
    hsa: "conditions", fsa: "conditions",
    summary: "Help with bathing, grooming, eating, dressing, toileting and similar daily needs can qualify as nursing-type or long-term care services.",
    condition: "For long-term care, a licensed health care practitioner must certify within the past 12 months that the person is chronically ill: unable to do at least two daily activities (eating, toileting, transferring, bathing, dressing, continence) without substantial help for at least 90 days, or in need of substantial supervision because of severe cognitive impairment. The care must follow a plan of care prescribed by a licensed practitioner.",
    doctorNote: true,
    watch: "Pub. 969 says a health FSA cannot pay for long-term care. An HSA can.",
    source: { pub: "502", section: "Long-Term Care; Nursing Services" },
  },
  {
    id: "ltc-services", name: "Qualified long-term care services", category: "Home care & aging",
    also: ["long term care", "custodial care", "memory care", "dementia care"],
    hsa: "conditions", fsa: "no",
    summary: "Care a chronically ill person needs: diagnostic, preventive, treating, rehabilitative, maintenance and personal care services.",
    condition: "The person must be certified chronically ill within the past 12 months, and the services must follow a plan of care prescribed by a licensed health care practitioner (see \"Home health aide\" above).",
    doctorNote: true,
    watch: "A health FSA cannot pay for long-term care at all (Pub. 969). This is one of the biggest differences between the two accounts.",
    source: { pub: "502", section: "Long-Term Care; Pub. 969, Distributions From an FSA" },
  },
  {
    id: "ltc-insurance", name: "Long-term care insurance premiums", category: "Home care & aging",
    hsa: "partial", fsa: "no",
    summary: "An HSA can pay premiums for a qualified long-term care insurance contract, up to an age-based limit each year.",
    condition: "The most you can count in 2025 is $480 (age 40 or under), $900 (41-50), $1,800 (51-60), $4,810 (61-70) or $6,020 (71 and over), per person. The contract must meet the IRS's definition of a qualified long-term care contract.",
    watch: "A health FSA cannot pay insurance premiums or long-term care (Pub. 969).",
    source: { pub: "969", section: "Distributions From an HSA, Insurance premiums; Pub. 502, Long-Term Care" },
  },
  {
    id: "nursing-home", name: "Nursing home or home for the aged", category: "Home care & aging",
    also: ["assisted living", "senior living", "care facility"],
    hsa: "conditions", fsa: "conditions",
    summary: "The cost of medical care in a nursing home or similar institution.",
    condition: "Meals and lodging count only if a principal reason for being there is to get medical care. If the reason is personal, only the part of the cost that is for medical or nursing care counts.",
    watch: "A health FSA cannot pay for long-term care (Pub. 969). Whether your plan will pay for medical care inside a nursing home is the plan's decision, so ask first.",
    source: { pub: "502", section: "Nursing Home" },
  },
  {
    id: "attendant-taxes", name: "Payroll taxes for a caregiver you employ", category: "Home care & aging",
    hsa: "conditions", fsa: "conditions",
    summary: "Social security, Medicare, FUTA and state employment taxes you pay for an attendant who provides medical care.",
    condition: "Only the share that relates to medical services counts, if the attendant also does personal and household work.",
    source: { pub: "502", section: "Nursing Services, Employment taxes" },
  },
  {
    id: "ramps", name: "Ramps and wider doorways", category: "Home care & aging",
    also: ["wheelchair ramp", "accessible entrance", "home modification", "aging in place"],
    hsa: "conditions", fsa: "conditions",
    summary: "Entrance or exit ramps, widening doorways and hallways, and modifying interior doorways to fit a disabled person's condition. These usually don't raise the home's value, so the full cost can count.",
    condition: "The main purpose must be medical care for you, your spouse or your dependent, and only reasonable costs count. Extras chosen for looks or architecture do not.",
    watch: "If an improvement raises your home's value, only the cost above that increase counts (IRS Worksheet A in Pub. 502). Plans commonly ask for proof of the medical need.",
    source: { pub: "502", section: "Capital Expenses" },
  },
  {
    id: "bathroom-mods", name: "Grab bars, handrails and bathroom changes", category: "Home care & aging",
    also: ["walk-in shower", "shower seat", "safety bars", "railings", "bathroom modification"],
    hsa: "conditions", fsa: "conditions",
    summary: "Installing railings, support bars or other modifications to bathrooms, and handrails or grab bars anywhere in the home, whether or not in a bathroom.",
    condition: "The main purpose must be medical care for a person with a disability or medical condition. Only reasonable costs count.",
    watch: "In a rented home, special plumbing fixtures bought and installed mainly for medical reasons can count in full (Pub. 502 gives a first-floor shower example).",
    source: { pub: "502", section: "Capital Expenses" },
  },
  {
    id: "home-other-mods", name: "Other home changes for a disability", category: "Home care & aging",
    also: ["lower cabinets", "stair modification", "door hardware", "outlets", "smoke alarm for deaf"],
    hsa: "conditions", fsa: "conditions",
    summary: "The IRS lists lowering or modifying kitchen cabinets and equipment, moving or modifying electrical outlets and fixtures, modifying stairways, modifying door hardware, modifying fire alarms and other warning systems, modifying areas in front of entrance doors, and grading the ground for access.",
    condition: "The main purpose must be medical care for a person with a disability. The list says \"include, but aren't limited to\" these items.",
    source: { pub: "502", section: "Capital Expenses" },
  },
  {
    id: "lifts", name: "Porch lifts and stair lifts", category: "Home care & aging",
    also: ["stairlift", "chair lift"],
    hsa: "conditions", fsa: "conditions",
    summary: "Installing porch lifts and other forms of lifts counts in full under the IRS's capital-expense rules.",
    condition: "The main purpose must be medical care for a person with a disability.",
    source: { pub: "502", section: "Capital Expenses" },
  },
  {
    id: "elevator", name: "Home elevator", category: "Home care & aging",
    hsa: "partial", fsa: "partial",
    summary: "The IRS says elevators generally add value to a house, so only the cost above the increase in your home's value counts.",
    condition: "Use IRS Worksheet A (cost minus the increase in the home's value). If the elevator adds as much value as it cost, none of it counts.",
    source: { pub: "502", section: "Capital Expenses" },
  },
  {
    id: "household-help", name: "Housekeeping, cooking and errands", category: "Home care & aging",
    also: ["cleaning", "laundry", "meal prep", "chore help"],
    hsa: "no", fsa: "no",
    summary: "The cost of household help does not qualify, even if a doctor recommends it.",
    watch: "If the same person gives nursing-type care, only the nursing share can count (see \"Nursing care at home\").",
    source: { pub: "502", section: "Household Help" },
  },

  // ───────────────────────── Equipment & supplies ─────────────────────────
  {
    id: "wheelchair", name: "Wheelchair", category: "Equipment & supplies",
    also: ["mobility", "scooter", "operating and maintaining"],
    hsa: "yes", fsa: "yes",
    summary: "A wheelchair used for the relief of a sickness or disability, plus the cost of operating and maintaining it.",
    source: { pub: "502", section: "Wheelchair" },
  },
  {
    id: "crutches", name: "Crutches", category: "Equipment & supplies",
    hsa: "yes", fsa: "yes",
    summary: "Buying or renting crutches.",
    source: { pub: "502", section: "Crutches" },
  },
  {
    id: "hearing-aids", name: "Hearing aids, batteries and repairs", category: "Equipment & supplies",
    also: ["hearing", "audiology"],
    hsa: "yes", fsa: "yes",
    summary: "The hearing aid, its batteries, repairs and maintenance needed to operate it.",
    source: { pub: "502", section: "Hearing Aids" },
  },
  {
    id: "oxygen", name: "Oxygen and oxygen equipment", category: "Equipment & supplies",
    hsa: "yes", fsa: "yes",
    summary: "Oxygen and equipment to relieve breathing problems caused by a medical condition.",
    source: { pub: "502", section: "Oxygen" },
  },
  {
    id: "artificial-limb", name: "Artificial limbs and prostheses", category: "Equipment & supplies",
    hsa: "yes", fsa: "yes",
    summary: "The cost of an artificial limb, and a breast prosthesis after a mastectomy for cancer.",
    source: { pub: "502", section: "Artificial Limb; Breast Reconstruction Surgery" },
  },
  {
    id: "diagnostic-devices", name: "Blood sugar monitors and other diagnostic devices", category: "Equipment & supplies",
    also: ["glucose meter", "test strips", "blood pressure monitor"],
    hsa: "yes", fsa: "yes",
    summary: "Devices used in diagnosing and treating illness and disease. The IRS's own example is a blood sugar test kit for someone with diabetes.",
    source: { pub: "502", section: "Diagnostic Devices" },
  },
  {
    id: "bandages", name: "Bandages and medical supplies", category: "Equipment & supplies",
    also: ["first aid", "dressings"],
    hsa: "yes", fsa: "yes",
    summary: "Medical supplies such as bandages.",
    source: { pub: "502", section: "Bandages" },
  },
  {
    id: "special-phone", name: "Special telephone equipment for deaf or hard-of-hearing people", category: "Equipment & supplies",
    also: ["TTY", "TDD", "captioned phone"],
    hsa: "yes", fsa: "yes",
    summary: "Equipment that lets a person who is deaf, hard of hearing, or has a speech disability use a regular telephone, and repairs to it.",
    source: { pub: "502", section: "Telephone" },
  },
  {
    id: "service-animal", name: "Guide dog or other service animal", category: "Equipment & supplies",
    also: ["seeing eye dog", "assistance dog"],
    hsa: "conditions", fsa: "conditions",
    summary: "Buying, training and maintaining a service animal, including food, grooming and vet care.",
    condition: "The animal must assist a person who is visually impaired, hearing disabled, or has another physical disability.",
    source: { pub: "502", section: "Guide Dog or Other Service Animal" },
  },
  {
    id: "braille", name: "Braille books and magazines", category: "Equipment & supplies",
    hsa: "partial", fsa: "partial",
    summary: "Only the part of the cost that is more than the regular printed edition.",
    source: { pub: "502", section: "Braille Books and Magazines" },
  },
  {
    id: "car-controls", name: "Hand controls and special equipment in a car", category: "Equipment & supplies",
    also: ["accessible vehicle", "wheelchair van"],
    hsa: "conditions", fsa: "conditions",
    summary: "Special hand controls and other equipment installed in a car for a person with a disability. For a car specially designed to hold a wheelchair, the extra cost over a regular car counts.",
    condition: "The equipment must be for the use of a person with a disability.",
    source: { pub: "502", section: "Car" },
  },
  {
    id: "contact-supplies", name: "Contact lens solution and supplies", category: "Equipment & supplies",
    hsa: "yes", fsa: "yes",
    summary: "Equipment and materials required for using contact lenses, such as saline solution and enzyme cleaner.",
    source: { pub: "502", section: "Contact Lenses" },
  },
  {
    id: "ppe", name: "Masks and hand sanitizer to prevent COVID-19", category: "Equipment & supplies",
    hsa: "conditions", fsa: "conditions",
    summary: "Personal protective equipment such as masks, hand sanitizer and sanitizing wipes.",
    condition: "The primary purpose must be preventing the spread of COVID-19.",
    source: { pub: "502", section: "Personal Protective Equipment" },
  },

  // ───────────────────────── Doctors & treatment ─────────────────────────
  {
    id: "physical", name: "Annual physical and diagnostic tests", category: "Doctors & treatment",
    also: ["checkup", "wellness exam"],
    hsa: "yes", fsa: "yes",
    summary: "An annual physical examination and diagnostic tests by a physician. You do not have to be ill.",
    source: { pub: "502", section: "Physical Examination" },
  },
  {
    id: "lab-xray", name: "Lab tests and X-rays", category: "Doctors & treatment",
    also: ["blood work", "imaging", "body scan"],
    hsa: "yes", fsa: "yes",
    summary: "Laboratory fees that are part of medical care, X-rays for medical reasons, and electronic body scans.",
    source: { pub: "502", section: "Laboratory Fees; X-ray; Body Scan" },
  },
  {
    id: "surgery", name: "Surgery and operations (not cosmetic)", category: "Doctors & treatment",
    also: ["operation", "hospital", "hospital stay"],
    hsa: "yes", fsa: "yes",
    summary: "Legal operations that are not cosmetic surgery, and inpatient hospital care, including meals and lodging when a principal reason for being there is medical care.",
    source: { pub: "502", section: "Operations; Hospital Services" },
  },
  {
    id: "alt-providers", name: "Chiropractor, osteopath and acupuncture", category: "Doctors & treatment",
    hsa: "yes", fsa: "yes",
    summary: "Fees paid to a chiropractor or osteopath for medical care, and acupuncture. Fees to a Christian Science practitioner for medical care also qualify.",
    source: { pub: "502", section: "Chiropractor; Osteopath; Acupuncture; Christian Science Practitioner" },
  },
  {
    id: "therapy", name: "Therapy received as medical treatment", category: "Doctors & treatment",
    also: ["physical therapy", "occupational therapy", "speech therapy"],
    hsa: "yes", fsa: "yes",
    summary: "Amounts you pay for therapy received as medical treatment.",
    source: { pub: "502", section: "Therapy" },
  },
  {
    id: "ambulance", name: "Ambulance", category: "Doctors & treatment",
    hsa: "yes", fsa: "yes",
    summary: "Ambulance service.",
    source: { pub: "502", section: "Ambulance" },
  },
  {
    id: "stop-smoking", name: "Stop-smoking program", category: "Doctors & treatment",
    also: ["quit smoking", "nicotine"],
    hsa: "yes", fsa: "yes",
    summary: "Fees for a program to stop smoking.",
    watch: "Pub. 502 says nicotine gum and patches don't count for the tax deduction. For an HSA or FSA, over-the-counter medicine counts since 2020 (see \"Over-the-counter medicine\").",
    source: { pub: "502", section: "Stop-Smoking Programs" },
  },
  {
    id: "weight-loss", name: "Weight-loss program", category: "Doctors & treatment",
    also: ["weight watchers", "obesity"],
    hsa: "conditions", fsa: "conditions",
    summary: "Fees for a program to lose weight, including a weight reduction group's membership and meeting fees.",
    condition: "Only if the weight loss treats a specific disease diagnosed by a physician, such as obesity, hypertension or heart disease. Diet food and gym, club or spa dues do not count.",
    doctorNote: true,
    source: { pub: "502", section: "Weight-Loss Program" },
  },
  {
    id: "special-food", name: "Special food for an illness", category: "Doctors & treatment",
    also: ["medical food", "gluten free", "formula"],
    hsa: "partial", fsa: "partial",
    summary: "Only the amount by which the special food costs more than a normal diet.",
    condition: "The food must not satisfy normal nutritional needs, must alleviate or treat an illness, and a physician must substantiate the need.",
    doctorNote: true,
    source: { pub: "502", section: "Weight-Loss Program (special food)" },
  },
  {
    id: "supplements", name: "Vitamins and nutritional supplements", category: "Doctors & treatment",
    also: ["herbal", "natural medicine", "probiotic"],
    hsa: "conditions", fsa: "conditions",
    summary: "Not covered if you take them to maintain ordinary good health.",
    condition: "Covered only if recommended by a medical practitioner as treatment for a specific medical condition diagnosed by a physician.",
    doctorNote: true,
    source: { pub: "502", section: "Nutritional Supplements" },
  },
  {
    id: "health-institute", name: "Treatment at a health institute", category: "Doctors & treatment",
    hsa: "conditions", fsa: "conditions",
    summary: "Fees for treatment at a health institute.",
    condition: "The treatment must be prescribed by a physician, and the physician must issue a statement that it is necessary to alleviate a physical or mental disability or illness.",
    doctorNote: true,
    source: { pub: "502", section: "Health Institute" },
  },
  {
    id: "wig", name: "Wig after hair loss from disease", category: "Doctors & treatment",
    hsa: "conditions", fsa: "conditions",
    summary: "The cost of a wig after total hair loss from disease.",
    condition: "Bought on a physician's advice, for the mental health of a patient who has lost all their hair from disease.",
    doctorNote: true,
    source: { pub: "502", section: "Wig" },
  },
  {
    id: "cosmetic", name: "Cosmetic surgery", category: "Doctors & treatment",
    also: ["face lift", "liposuction", "hair transplant", "hair removal", "electrolysis"],
    hsa: "conditions", fsa: "conditions",
    summary: "Generally not covered: procedures aimed at appearance that don't meaningfully promote proper function or prevent or treat illness.",
    condition: "Covered when it corrects a deformity from a congenital abnormality, an accident or trauma, or a disfiguring disease. Breast reconstruction after cancer surgery is covered.",
    source: { pub: "502", section: "Cosmetic Surgery; Breast Reconstruction Surgery" },
  },
  {
    id: "transplant", name: "Organ donor or transplant care", category: "Doctors & treatment",
    hsa: "yes", fsa: "yes",
    summary: "Medical care you receive as a donor or possible donor of a kidney or other organ, including transportation.",
    source: { pub: "502", section: "Transplants" },
  },
  {
    id: "medical-conference", name: "Medical conference about a chronic illness", category: "Doctors & treatment",
    hsa: "conditions", fsa: "conditions",
    summary: "Admission and transportation for a conference about the chronic illness of you, your spouse or your dependent.",
    condition: "Most of the time must be spent in sessions on medical information. Meals and lodging do not count.",
    source: { pub: "502", section: "Medical Conferences" },
  },

  // ───────────────────────── Mental health & addiction ─────────────────────────
  {
    id: "psych", name: "Psychiatrist, psychologist and psychoanalysis", category: "Mental health & addiction",
    also: ["counseling", "therapist", "talk therapy"],
    hsa: "yes", fsa: "yes",
    summary: "Psychiatric care, fees to a psychologist for medical care, and psychoanalysis (but not psychoanalysis that is part of required training to become a psychoanalyst).",
    source: { pub: "502", section: "Psychiatric Care; Psychologist; Psychoanalysis" },
  },
  {
    id: "addiction-inpatient", name: "Inpatient treatment for alcohol or drug addiction", category: "Mental health & addiction",
    also: ["rehab"],
    hsa: "yes", fsa: "yes",
    summary: "Treatment at a therapeutic center, including the meals and lodging the center provides during treatment.",
    source: { pub: "502", section: "Alcoholism; Drug Addiction" },
  },
  {
    id: "recovery-meetings", name: "Travel to recovery meetings (such as AA)", category: "Mental health & addiction",
    hsa: "conditions", fsa: "conditions",
    summary: "Transportation to and from recovery support meetings in your community.",
    condition: "Only if competent medical advice says membership is necessary to treat the disease.",
    doctorNote: true,
    source: { pub: "502", section: "Alcoholism; Drug Addiction" },
  },
  {
    id: "special-education", name: "Special education for a learning disability", category: "Mental health & addiction",
    also: ["tutoring", "dyslexia", "braille lessons", "lip reading"],
    hsa: "conditions", fsa: "conditions",
    summary: "Tutoring by a specially trained teacher, or the cost of a school that provides special education, for a child with learning disabilities caused by mental or physical impairments. Teaching Braille, lip reading, and remedial language training for a birth-defect condition also qualify.",
    condition: "On a doctor's recommendation, and overcoming the learning disability must be the primary reason for the school, with ordinary education incidental.",
    doctorNote: true,
    source: { pub: "502", section: "Special Education" },
  },
  {
    id: "special-home", name: "Special home for a person with an intellectual or developmental disability", category: "Mental health & addiction",
    hsa: "conditions", fsa: "conditions",
    summary: "The cost of keeping the person in a special home that is not a relative's home.",
    condition: "On the recommendation of a psychiatrist, to help the person adjust from life in a mental hospital to community living.",
    doctorNote: true,
    source: { pub: "502", section: "Intellectually and Developmentally Disabled, Special Home for" },
  },

  // ───────────────────────── Dental & vision ─────────────────────────
  {
    id: "dental", name: "Dental care", category: "Dental & vision",
    also: ["dentist", "cleaning", "braces", "fillings", "dentures", "orthodontist", "sealants", "fluoride", "extraction"],
    hsa: "yes", fsa: "yes",
    summary: "Cleanings, sealants, fluoride treatments, X-rays, fillings, braces, extractions, dentures and artificial teeth.",
    source: { pub: "502", section: "Dental Treatment; Artificial Teeth" },
  },
  {
    id: "whitening", name: "Teeth whitening", category: "Not eligible",
    hsa: "no", fsa: "no",
    summary: "Not covered. The IRS treats it as cosmetic.",
    source: { pub: "502", section: "Teeth Whitening" },
  },
  {
    id: "eye-care", name: "Eye exams, glasses and contact lenses", category: "Dental & vision",
    also: ["optometrist", "eyeglasses", "prescription glasses"],
    hsa: "yes", fsa: "yes",
    summary: "Eye examinations, and eyeglasses and contact lenses needed for medical reasons.",
    source: { pub: "502", section: "Eye Exam; Eyeglasses; Contact Lenses" },
  },
  {
    id: "lasik", name: "Laser eye surgery", category: "Dental & vision",
    also: ["LASIK", "radial keratotomy"],
    hsa: "yes", fsa: "yes",
    summary: "Eye surgery to treat defective vision, such as laser eye surgery or radial keratotomy.",
    source: { pub: "502", section: "Eye Surgery" },
  },

  // ───────────────────────── Medicines ─────────────────────────
  {
    id: "rx", name: "Prescription medicine and insulin", category: "Medicines",
    also: ["prescription", "drugs"],
    hsa: "yes", fsa: "yes",
    summary: "Medicines and drugs prescribed by a doctor, and insulin.",
    source: { pub: "502", section: "Medicines" },
  },
  {
    id: "otc", name: "Over-the-counter medicine", category: "Medicines",
    also: ["pain reliever", "aspirin", "cold medicine", "allergy", "antacid", "OTC"],
    hsa: "yes", fsa: "yes",
    summary: "Medicine you can buy without a prescription now counts for an HSA or FSA, whether or not a doctor prescribed it.",
    watch: "This is a rule for HSAs and FSAs only. Pub. 502 still says non-prescription drugs (other than insulin) don't count for the itemized tax deduction, so don't be surprised when those two pages seem to disagree. Pub. 969 states the over-the-counter rule for FSAs; the IRS confirmed the same change for HSAs when Congress passed it in 2020.",
    source: { pub: "969", section: "Distributions From an FSA, Qualified medical expenses; IRS news release IR-2020-122" },
  },
  {
    id: "menstrual", name: "Menstrual care products", category: "Medicines",
    also: ["tampons", "pads", "period"],
    hsa: "yes", fsa: "yes",
    summary: "Amounts paid for menstrual care products are treated as paid for medical care.",
    source: { pub: "969", section: "Distributions From an HSA / FSA, Qualified medical expenses" },
  },
  {
    id: "imported-drugs", name: "Medicine brought in from another country", category: "Medicines",
    hsa: "conditions", fsa: "conditions",
    summary: "In general, a prescribed drug brought in or ordered from another country does not count.",
    condition: "It counts only if it was imported legally, for example a drug the FDA says individuals can legally import. A drug you buy and use in another country counts if it is legal in both countries.",
    source: { pub: "502", section: "Medicines and Drugs From Other Countries" },
  },
  {
    id: "marijuana", name: "Marijuana and other controlled substances illegal under federal law", category: "Not eligible",
    hsa: "no", fsa: "no",
    summary: "Not covered, even where state law allows them.",
    source: { pub: "502", section: "Controlled Substances" },
  },

  // ───────────────────────── Family & pregnancy ─────────────────────────
  {
    id: "birth-control", name: "Birth control, condoms and sterilization", category: "Family & pregnancy",
    also: ["vasectomy", "contraception", "tubal ligation"],
    hsa: "yes", fsa: "yes",
    summary: "Birth control pills prescribed by a doctor, condoms, and a legal sterilization such as a vasectomy.",
    source: { pub: "502", section: "Birth Control Pills; Condoms; Sterilization; Vasectomy" },
  },
  {
    id: "fertility", name: "Fertility treatment", category: "Family & pregnancy",
    also: ["IVF", "in vitro", "egg freezing", "sperm storage"],
    hsa: "yes", fsa: "yes",
    summary: "Procedures to overcome an inability to have children, for you, your spouse or your dependent: in vitro fertilization (including temporary storage of eggs or sperm) and surgery, including reversal of prior sterilization.",
    watch: "Payments to a gestational surrogate do not count (Pub. 502, Surrogacy Expenses).",
    source: { pub: "502", section: "Fertility Enhancement" },
  },
  {
    id: "pregnancy-test", name: "Pregnancy test kits", category: "Family & pregnancy",
    hsa: "yes", fsa: "yes",
    summary: "A kit bought to find out whether you are pregnant.",
    source: { pub: "502", section: "Pregnancy Test Kit" },
  },
  {
    id: "breast-pump", name: "Breast pumps and lactation supplies", category: "Family & pregnancy",
    also: ["nursing", "breastfeeding"],
    hsa: "yes", fsa: "yes",
    summary: "Breast pumps and supplies that assist lactation. Extra bottles for food storage do not count.",
    source: { pub: "502", section: "Breast Pumps and Supplies" },
  },
  {
    id: "abortion", name: "Legal abortion", category: "Family & pregnancy",
    hsa: "yes", fsa: "yes",
    summary: "The amount you pay for a legal abortion.",
    source: { pub: "502", section: "Abortion" },
  },
  {
    id: "maternity-clothes", name: "Maternity clothes", category: "Not eligible",
    hsa: "no", fsa: "no",
    summary: "Not covered.",
    source: { pub: "502", section: "Maternity Clothes" },
  },
  {
    id: "childcare", name: "Babysitting and childcare", category: "Not eligible",
    also: ["day care", "nanny"],
    hsa: "no", fsa: "no",
    summary: "Not covered, even if it lets you or your child get medical or dental treatment.",
    watch: "Childcare may qualify for a different account (a dependent care FSA) or for a tax credit. That is a separate account.",
    source: { pub: "502", section: "Baby Sitting, Childcare, and Nursing Services for a Normal, Healthy Baby" },
  },
  {
    id: "diapers", name: "Diapers", category: "Family & pregnancy",
    also: ["incontinence", "adult diapers"],
    hsa: "conditions", fsa: "conditions",
    summary: "Not covered in general.",
    condition: "Covered when needed to relieve the effects of a particular disease.",
    source: { pub: "502", section: "Diaper Service" },
  },

  // ───────────────────────── Insurance premiums ─────────────────────────
  {
    id: "health-premiums", name: "Health, dental and vision insurance premiums", category: "Insurance premiums",
    hsa: "no", fsa: "no",
    summary: "A health FSA cannot pay health insurance premiums. An HSA cannot either, apart from the exceptions listed below.",
    source: { pub: "969", section: "Distributions From an HSA, Insurance premiums; Distributions From an FSA" },
  },
  {
    id: "cobra", name: "COBRA continuation coverage premiums", category: "Insurance premiums",
    hsa: "yes", fsa: "no",
    summary: "An HSA can pay premiums for health care continuation coverage such as COBRA, for you, your spouse or a dependent.",
    source: { pub: "969", section: "Distributions From an HSA, Insurance premiums" },
  },
  {
    id: "unemployment-premiums", name: "Health coverage premiums while receiving unemployment", category: "Insurance premiums",
    hsa: "yes", fsa: "no",
    summary: "An HSA can pay for health care coverage while you receive unemployment compensation under federal or state law.",
    source: { pub: "969", section: "Distributions From an HSA, Insurance premiums" },
  },
  {
    id: "medicare-premiums", name: "Medicare premiums (Parts B and D)", category: "Insurance premiums",
    hsa: "conditions", fsa: "no",
    summary: "An HSA can pay Medicare and other health care coverage premiums once you are 65 or older.",
    condition: "You must be 65 or older. If you are younger, an HSA generally cannot pay Medicare premiums for a spouse or dependent who is 65 or older.",
    watch: "Premiums for a Medicare supplement policy (Medigap) are not covered.",
    source: { pub: "969", section: "Distributions From an HSA, Insurance premiums; Pub. 502, Medicare Part B, Part D" },
  },
  {
    id: "medigap", name: "Medicare supplement (Medigap) premiums", category: "Not eligible",
    hsa: "no", fsa: "no",
    summary: "Not covered by an HSA or an FSA.",
    source: { pub: "969", section: "Distributions From an HSA, Insurance premiums" },
  },
  {
    id: "life-insurance", name: "Life insurance and income-replacement policies", category: "Not eligible",
    also: ["disability insurance"],
    hsa: "no", fsa: "no",
    summary: "Not covered, including policies that replace lost earnings or pay a set amount for hospital days.",
    source: { pub: "502", section: "Insurance Premiums You Can't Include" },
  },

  // ───────────────────────── Travel to care ─────────────────────────
  {
    id: "transport", name: "Getting to medical care", category: "Travel to care",
    also: ["mileage", "gas", "taxi", "bus", "parking", "tolls", "rideshare"],
    hsa: "yes", fsa: "yes",
    summary: "Bus, taxi, train or plane fares, ambulance, and out-of-pocket car costs (gas and oil) or the standard rate of 21 cents a mile for 2025, plus parking and tolls. A parent going with a child, or a nurse who must give treatment on the trip, can be included.",
    condition: "The travel must be primarily for and essential to medical care. Going to and from work, personal trips, and travel only for general health do not count.",
    source: { pub: "502", section: "Transportation" },
  },
  {
    id: "lodging", name: "Lodging away from home for treatment", category: "Travel to care",
    also: ["hotel", "trip"],
    hsa: "conditions", fsa: "conditions",
    summary: "Up to $50 a night per person, and the same for a person traveling with the patient. Meals are not included.",
    condition: "The lodging must be primarily for and essential to medical care given by a doctor in a licensed hospital or an equivalent medical facility, and not lavish, with no significant element of vacation.",
    source: { pub: "502", section: "Lodging; Trips" },
  },

  // ───────────────────────── Not eligible ─────────────────────────
  {
    id: "gym", name: "Gym, health club and spa dues", category: "Not eligible",
    also: ["fitness", "yoga", "swimming lessons", "dance lessons"],
    hsa: "no", fsa: "no",
    summary: "Not covered, even on a doctor's recommendation, if they are only for general health. Separate fees charged for a weight-loss activity that treats a diagnosed disease can count.",
    source: { pub: "502", section: "Health Club Dues; Dancing Lessons; Swimming Lessons" },
  },
  {
    id: "toiletries", name: "Toothpaste, toothbrushes and everyday personal items", category: "Not eligible",
    also: ["toiletries", "cosmetics"],
    hsa: "no", fsa: "no",
    summary: "An item ordinarily used for personal or family purposes does not count unless it is used primarily to prevent or alleviate a physical or mental disability or illness. A toothbrush and toothpaste are the IRS's example of what does not count.",
    watch: "If a person with a disability must buy such an item in a special form, the extra cost over the normal form can count.",
    source: { pub: "502", section: "Personal Use Items" },
  },
  {
    id: "diet-food", name: "Diet food and beverages", category: "Not eligible",
    hsa: "no", fsa: "no",
    summary: "Not covered, because they replace what you would normally eat. Special food for an illness can partly count (see \"Special food for an illness\").",
    source: { pub: "502", section: "Weight-Loss Program" },
  },
  {
    id: "funeral", name: "Funeral expenses", category: "Not eligible",
    hsa: "no", fsa: "no",
    summary: "Not covered.",
    source: { pub: "502", section: "Funeral Expenses" },
  },
  {
    id: "vet", name: "Veterinary fees", category: "Not eligible",
    also: ["pet", "dog"],
    hsa: "no", fsa: "no",
    summary: "Generally not covered. The exception is a service animal (see \"Guide dog or other service animal\").",
    source: { pub: "502", section: "Veterinary Fees" },
  },
];

export const CATEGORY_ORDER: SpendCategory[] = [
  "Home care & aging",
  "Equipment & supplies",
  "Doctors & treatment",
  "Mental health & addiction",
  "Dental & vision",
  "Medicines",
  "Family & pregnancy",
  "Insurance premiums",
  "Travel to care",
  "Not eligible",
];
