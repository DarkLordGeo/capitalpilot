/**
 * SIMULATED DATA. Every institution, account, counterparty, rate and list below is fictional
 * and exists only to demonstrate the platform. Nothing here is market data or a real bank capability.
 */
import { Decimal, type Currency } from "./money";
import { makeIban } from "./iban";

export const SIMULATED = true;

export interface InstitutionProfile {
  id: string;
  name: string;
  bic: string;
  country: string;
  adapter: "mock-api" | "file-iso20022";
  perTxLimit: { amount: Decimal; currency: Currency };
  dailyLimit: { amount: Decimal; currency: Currency };
  cutoffLocal: string; // HH:MM
  timezone: string;
  painVersion: "pain.001.001.09" | "pain.001.001.03";
  currencies: Currency[];
}

export const INSTITUTIONS: InstitutionProfile[] = [
  {
    id: "meridian",
    name: "Meridian Bank (mock)",
    bic: "MRDNDEFF",
    country: "DE",
    adapter: "mock-api",
    perTxLimit: { amount: new Decimal(5_000_000), currency: "EUR" },
    dailyLimit: { amount: new Decimal(12_000_000), currency: "EUR" },
    cutoffLocal: "15:00",
    timezone: "Europe/Berlin",
    painVersion: "pain.001.001.09",
    currencies: ["EUR", "USD", "GBP", "CHF"],
  },
  {
    id: "caspian",
    name: "Caspian Commercial (mock)",
    bic: "CSPCGE22",
    country: "GE",
    adapter: "file-iso20022",
    perTxLimit: { amount: new Decimal(2_000_000), currency: "USD" },
    dailyLimit: { amount: new Decimal(8_000_000), currency: "USD" },
    cutoffLocal: "16:00",
    timezone: "Asia/Tbilisi",
    painVersion: "pain.001.001.03",
    currencies: ["USD", "EUR", "GEL"],
  },
  {
    id: "aurora",
    name: "Aurora Bank (mock)",
    bic: "AURRGE22",
    country: "GE",
    adapter: "mock-api",
    perTxLimit: { amount: new Decimal(10_000_000), currency: "GEL" },
    dailyLimit: { amount: new Decimal(25_000_000), currency: "GEL" },
    cutoffLocal: "17:00",
    timezone: "Asia/Tbilisi",
    painVersion: "pain.001.001.09",
    currencies: ["GEL", "USD", "EUR"],
  },
];

export interface Account {
  id: string;
  name: string;
  institutionId: string;
  iban: string;
  currency: Currency;
  balance: Decimal;
}

export const ORGANIZATION = { id: "org_demo", name: "Kartli Trading LLC (demo)", country: "GE", lei: "DEMO00000000000000001" };

export const ACCOUNTS: Account[] = [
  { id: "acc_eur", name: "EUR Operating", institutionId: "meridian", iban: makeIban("DE", "500105175407324931"), currency: "EUR", balance: new Decimal(2_900_000) },
  { id: "acc_usd", name: "USD Treasury", institutionId: "caspian", iban: makeIban("GE", "CS0000000608126541"), currency: "USD", balance: new Decimal(6_500_000) },
  { id: "acc_gel", name: "GEL Main", institutionId: "aurora", iban: makeIban("GE", "AU0000000214365870"), currency: "GEL", balance: new Decimal(12_000_000) },
];

export interface Counterparty {
  id: string;
  name: string;
  aliases: string[];
  country: string;
  countryName: string;
  iban: string;
  bic: string;
  onboarded: boolean;
}

export const COUNTERPARTIES: Counterparty[] = [
  { id: "cp_hanseatic", name: "Hanseatic Components GmbH", aliases: ["hanseatic"], country: "DE", countryName: "Germany", iban: makeIban("DE", "200400600526157800"), bic: "HNSADEHH", onboarded: true },
  { id: "cp_lumen", name: "Lumen Textiles S.r.l.", aliases: ["lumen"], country: "IT", countryName: "Italy", iban: makeIban("IT", "X0542811101000000123456"), bic: "LUMNITMM", onboarded: true },
  { id: "cp_anatolia", name: "Anatolia Steel A.S.", aliases: ["anatolia"], country: "TR", countryName: "Turkey", iban: makeIban("TR", "0006100519786457841326"), bic: "ANSTTRIS", onboarded: true },
  { id: "cp_baltic", name: "Baltic Freight Partners UAB", aliases: ["baltic freight", "baltic"], country: "LT", countryName: "Lithuania", iban: makeIban("LT", "1000011101001000"), bic: "BLFTLT2X", onboarded: true },
  { id: "cp_northwind", name: "Northwind Maritime FZE", aliases: ["northwind"], country: "AE", countryName: "United Arab Emirates", iban: makeIban("AE", "0331234567890123456"), bic: "NWMRAEAD", onboarded: false },
];

/** Simulated USD-based mid rates: 1 unit of currency = X USD. */
export const FX_USD: Record<Currency, Decimal> = {
  USD: new Decimal(1),
  EUR: new Decimal("1.0850"),
  GBP: new Decimal("1.2700"),
  GEL: new Decimal("0.3700"),
  CHF: new Decimal("1.1250"),
};
export const FX_SPREAD_BPS = 35;
export const FX_AS_OF = "simulated fixture";

/** Simulated screening list. Fictional entities only. */
export const WATCHLIST = [
  { name: "Northwind Maritime FZE", list: "DEMO-SANCTIONS-LIST", reason: "Simulated designated entity" },
  { name: "Volga Ridge Shipping", list: "DEMO-SANCTIONS-LIST", reason: "Simulated designated entity" },
];

/** Demo jurisdiction tiers. Not legal or compliance advice. */
export const JURISDICTION_TIER: Record<string, "standard" | "enhanced" | "prohibited"> = {
  DE: "standard", IT: "standard", LT: "standard", GE: "standard", FR: "standard", NL: "standard", GB: "standard", US: "standard",
  TR: "enhanced", AE: "enhanced",
  IR: "prohibited", KP: "prohibited", SY: "prohibited",
};

export interface LoanOffer {
  id: string;
  lender: string;
  annualRate: Decimal;
  arrangementFeePct: Decimal;
  monthlyFee: Decimal;
  covenants: string[];
}

export const LOAN_OFFERS: LoanOffer[] = [
  { id: "lo_meridian", lender: "Meridian Bank (mock)", annualRate: new Decimal("0.0510"), arrangementFeePct: new Decimal("0.0050"), monthlyFee: new Decimal(250), covenants: ["Net debt / EBITDA < 3.0x", "Quarterly reporting"] },
  { id: "lo_caspian", lender: "Caspian Commercial (mock)", annualRate: new Decimal("0.0485"), arrangementFeePct: new Decimal("0.0125"), monthlyFee: new Decimal(0), covenants: ["Pledge of receivables", "Early repayment fee 2%"] },
  { id: "lo_aurora", lender: "Aurora Bank (mock)", annualRate: new Decimal("0.0495"), arrangementFeePct: new Decimal("0.0075"), monthlyFee: new Decimal(500), covenants: ["Minimum cash balance 1M", "Annual audited accounts"] },
];

/** Approval policy by amount (in EUR equivalent). */
export const APPROVAL_POLICY = [
  { upToEur: new Decimal(100_000), roles: ["Finance Manager"] },
  { upToEur: new Decimal(1_000_000), roles: ["Finance Manager", "Treasurer"] },
  { upToEur: new Decimal(Infinity), roles: ["Finance Manager", "Treasurer", "CFO"] },
] as const;

export const ROLES = ["Initiator", "Finance Manager", "Treasurer", "CFO", "Viewer"] as const;
export type Role = (typeof ROLES)[number];
