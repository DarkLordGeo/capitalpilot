"""Payment File Generator: ISO 20022-style pain.001.001.09 XML (fictional data, SIMULATED)."""
from __future__ import annotations

from xml.sax.saxutils import escape

from app.core.money import D, q


def _txt(s: str, n: int = 70) -> str:
    tr = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss", "Ş": "S", "ş": "s"})
    return escape(s.translate(tr)[:n])


def build_pain001(*, msg_id: str, created: str, company: dict, debtor_account: dict, debtor_bic: str, payment: dict) -> str:
    b = payment["beneficiary"]
    amt = f"{q(D(payment['amount']), payment['currency'])}"
    sepa = payment["currency"] == "EUR" and b.get("iban") and b["iban"][:2] in {"DE", "NL", "IT", "FR", "ES", "BE", "AT", "GB"}
    acct = f"<IBAN>{escape(b['iban'])}</IBAN>" if b.get("iban") else f"<Othr><Id>{escape(b.get('account_number', ''))}</Id></Othr>"
    dacct = f"<IBAN>{escape(debtor_account['iban'])}</IBAN>" if debtor_account.get("iban") else f"<Othr><Id>{escape(debtor_account.get('account_number', ''))}</Id></Othr>"
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!-- SIMULATED — CapitalPilot demo environment. Fictional data. Not for submission to any bank. -->
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>{escape(msg_id)}</MsgId>
      <CreDtTm>{escape(created[:19])}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>{amt}</CtrlSum>
      <InitgPty><Nm>{_txt(company['name'])}</Nm><Id><OrgId><LEI>{escape(company['lei'])}</LEI></OrgId></Id></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>{escape(msg_id)}-1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>{amt}</CtrlSum>
      <PmtTpInf>{'<SvcLvl><Cd>SEPA</Cd></SvcLvl>' if sepa else ''}<InstrPrty>HIGH</InstrPrty></PmtTpInf>
      <ReqdExctnDt><Dt>{escape(payment['execution_date'])}</Dt></ReqdExctnDt>
      <Dbtr><Nm>{_txt(company['name'])}</Nm><PstlAdr><Ctry>{escape(company['country'])}</Ctry></PstlAdr></Dbtr>
      <DbtrAcct><Id>{dacct}</Id><Ccy>{escape(debtor_account['currency'])}</Ccy></DbtrAcct>
      <DbtrAgt><FinInstnId><BICFI>{escape(debtor_bic)}</BICFI></FinInstnId></DbtrAgt>
      <ChrgBr>{'SLEV' if sepa else 'SHAR'}</ChrgBr>
      <CdtTrfTxInf>
        <PmtId><InstrId>{escape(payment['id'])}</InstrId><EndToEndId>{escape(payment.get('reference') or payment['id'])}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="{escape(payment['currency'])}">{amt}</InstdAmt></Amt>
        <CdtrAgt><FinInstnId><BICFI>{escape(b.get('bic', 'NOTPROVIDED'))}</BICFI></FinInstnId></CdtrAgt>
        <Cdtr><Nm>{_txt(b['name'])}</Nm><PstlAdr><TwnNm>{_txt(b.get('city', ''), 35)}</TwnNm><Ctry>{escape(b['country'])}</Ctry></PstlAdr></Cdtr>
        <CdtrAcct><Id>{acct}</Id></CdtrAcct>
        <RmtInf><Ustrd>{_txt(payment.get('remittance') or payment.get('reference') or '', 140)}</Ustrd></RmtInf>
      </CdtTrfTxInf>
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
"""
