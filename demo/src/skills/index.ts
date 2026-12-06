import { SkillRegistry } from "./registry";
import { fxAnalysis } from "./fx";
import { paymentPlanning, complianceScreening, documentIntelligence, approvalWorkflow, paymentFileGeneration } from "./payments";
import { loanComparison } from "./loans";

export function createRegistry(): SkillRegistry {
  return new SkillRegistry()
    .register(paymentPlanning)
    .register(fxAnalysis)
    .register(complianceScreening)
    .register(documentIntelligence)
    .register(approvalWorkflow)
    .register(paymentFileGeneration)
    .register(loanComparison);
}

export { SkillRegistry };
