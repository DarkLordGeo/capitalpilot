import type { Skill, SkillContext, SkillResult } from "../core/types";

export class SkillRegistry {
  private skills = new Map<string, Skill<any, any>>();

  register(skill: Skill<any, any>): this {
    if (this.skills.has(skill.id)) throw new Error(`Skill ${skill.id} already registered`);
    this.skills.set(skill.id, skill);
    return this;
  }

  get(id: string): Skill<any, any> {
    const s = this.skills.get(id);
    if (!s) throw new Error(`Unknown skill ${id}`);
    return s;
  }

  list(): Skill<any, any>[] {
    return [...this.skills.values()];
  }

  /** Validation, permission check and audit wrap every skill run. */
  run<I, O>(id: string, input: I, ctx: SkillContext): SkillResult<O> {
    const skill = this.get(id) as Skill<I, O>;
    if (!skill.permissions.includes(ctx.actor.role)) throw new Error(`Role ${ctx.actor.role} may not run ${skill.name}`);
    const problems = skill.validate(input);
    if (problems.length) throw new Error(`${skill.name}: ${problems.join("; ")}`);
    const res = skill.run(input, ctx);
    ctx.audit("skill.run", {
      skill: id,
      findings: res.findings.map((f) => `${f.level}: ${f.message}`),
      assumptions: res.assumptions,
    });
    return res;
  }
}
