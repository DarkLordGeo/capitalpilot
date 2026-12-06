/** ISO 20022 customer credit transfer initiation (pain.001) generator. */
import { Decimal } from "./money";

export interface Pain001Tx {
  endToEndId: string;
  amount: Decimal;
  currency: string;
  creditorName: string;
  creditorIban: string;
  creditorBic: string;
  creditorCountry: string;
  remittance: string;
}

export interface Pain001Input {
  version: "pain.001.001.09" | "pain.001.001.03";
  messageId: string;
  createdAt: string;
  initiatingParty: string;
  debtorName: string;
  debtorCountry: string;
  debtorIban: string;
  debtorBic: string;
  executionDate: string;
  transactions: Pain001Tx[];
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
/** ISO 20022 Max35/Max140 text: trim to length. */
const max = (s: string, n: number) => esc(s.slice(0, n));

export function buildPain001(p: Pain001Input): string {
  if (p.transactions.length === 0) throw new Error("No transactions");
  const v9 = p.version === "pain.001.001.09";
  const ctrlSum = p.transactions.reduce((a, t) => a.plus(t.amount), new Decimal(0)).toFixed(2);
  const agent = (bic: string) => (v9 ? `<FinInstnId><BICFI>${esc(bic)}</BICFI></FinInstnId>` : `<FinInstnId><BIC>${esc(bic)}</BIC></FinInstnId>`);
  const reqDate = v9 ? `<ReqdExctnDt><Dt>${p.executionDate}</Dt></ReqdExctnDt>` : `<ReqdExctnDt>${p.executionDate}</ReqdExctnDt>`;
  const txs = p.transactions
    .map(
      (t) => `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${max(t.endToEndId, 35)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="${esc(t.currency)}">${t.amount.toFixed(2)}</InstdAmt></Amt>
        <CdtrAgt>${agent(t.creditorBic)}</CdtrAgt>
        <Cdtr><Nm>${max(t.creditorName, 140)}</Nm><PstlAdr><Ctry>${esc(t.creditorCountry)}</Ctry></PstlAdr></Cdtr>
        <CdtrAcct><Id><IBAN>${esc(t.creditorIban)}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${max(t.remittance, 140)}</Ustrd></RmtInf>
      </CdtTrfTxInf>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:${p.version}">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${max(p.messageId, 35)}</MsgId>
      <CreDtTm>${p.createdAt}</CreDtTm>
      <NbOfTxs>${p.transactions.length}</NbOfTxs>
      <CtrlSum>${ctrlSum}</CtrlSum>
      <InitgPty><Nm>${max(p.initiatingParty, 140)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${max(p.messageId + "-1", 35)}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${p.transactions.length}</NbOfTxs>
      <CtrlSum>${ctrlSum}</CtrlSum>
      ${reqDate}
      <Dbtr><Nm>${max(p.debtorName, 140)}</Nm><PstlAdr><Ctry>${esc(p.debtorCountry)}</Ctry></PstlAdr></Dbtr>
      <DbtrAcct><Id><IBAN>${esc(p.debtorIban)}</IBAN></Id></DbtrAcct>
      <DbtrAgt>${agent(p.debtorBic)}</DbtrAgt>
${txs}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}
