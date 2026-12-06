"""Wires services together. Swap the repository here to move from SQLite to PostgreSQL."""
from __future__ import annotations

import os

from app.repository.seed import build_seed
from app.repository.sqlite_repo import SQLiteRepository
from app.services.approval_service import ApprovalService
from app.services.compliance_simulator import ComplianceSimulator
from app.services.core import AppContext
from app.services.document_intelligence import DocumentIntelligence
from app.services.fx_service import FxService
from app.services.loan_service import compare_offers
from app.services.mock_bank_adapter import MockBankAdapter
from app.services.payment_service import PaymentService
from app.services.risk_engine import RiskEngine
from app.services.treasury_service import TreasuryService


class Services:
    def __init__(self, db_path: str | None = None):
        path = db_path or os.environ.get("CAPITALPILOT_DB", ":memory:")
        self.repo = SQLiteRepository(path)
        if not self.repo.get("company", "meridian"):
            self.repo.reset(build_seed())
        self.ctx = AppContext(self.repo)
        self.fx = FxService(self.ctx)
        self.bank = MockBankAdapter(self.ctx)
        self.treasury = TreasuryService(self.ctx, self.fx, self.bank)
        self.payments = PaymentService(self.ctx, self.fx, self.bank)
        self.risk = RiskEngine(self.ctx)
        self.compliance = ComplianceSimulator(self.ctx)
        self.approvals = ApprovalService(self.ctx)
        self.docs = DocumentIntelligence(self.ctx)
        self.loans_compare = compare_offers

    def reset(self):
        self.repo.reset(build_seed())
