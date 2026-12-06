/**
 * Integration adapter layer. Core logic talks only to BankAdapter; each institution gets its own adapter.
 * Both adapters here are simulations.
 */
import { INSTITUTIONS, type InstitutionProfile } from "./fixtures";

export interface AuthorizationProof {
  operationId: string;
  approvedBy: { name: string; role: string; at: string }[];
  requiredRoles: string[];
}

export interface SubmissionResult {
  status: "ACCEPTED_SIMULATED" | "FILE_READY" | "REJECTED";
  reference?: string;
  message: string;
}

export interface BankAdapter {
  readonly institution: InstitutionProfile;
  readonly mode: "api" | "file";
  submit(painXml: string, auth: AuthorizationProof): SubmissionResult;
}

function assertAuthorized(auth: AuthorizationProof) {
  const have = new Set(auth.approvedBy.map((a) => a.role));
  const missing = auth.requiredRoles.filter((r) => !have.has(r));
  if (missing.length) throw new Error(`Not authorized: missing approval from ${missing.join(", ")}`);
}

class MockApiAdapter implements BankAdapter {
  readonly mode = "api" as const;
  constructor(readonly institution: InstitutionProfile) {}
  submit(painXml: string, auth: AuthorizationProof): SubmissionResult {
    assertAuthorized(auth);
    if (!painXml.includes(this.institution.painVersion))
      return { status: "REJECTED", message: `${this.institution.name} expects ${this.institution.painVersion}` };
    const ref = `SIM-${this.institution.id.toUpperCase()}-${auth.operationId.slice(-6)}`;
    return { status: "ACCEPTED_SIMULATED", reference: ref, message: `Simulated acceptance by ${this.institution.name}. No money moved.` };
  }
}

class FileAdapter implements BankAdapter {
  readonly mode = "file" as const;
  constructor(readonly institution: InstitutionProfile) {}
  submit(_painXml: string, auth: AuthorizationProof): SubmissionResult {
    assertAuthorized(auth);
    return { status: "FILE_READY", message: `${this.institution.name} has no API: download the ${this.institution.painVersion} file and upload it in the bank portal.` };
  }
}

export function adapterFor(institutionId: string): BankAdapter {
  const inst = INSTITUTIONS.find((i) => i.id === institutionId);
  if (!inst) throw new Error(`Unknown institution ${institutionId}`);
  return inst.adapter === "mock-api" ? new MockApiAdapter(inst) : new FileAdapter(inst);
}
