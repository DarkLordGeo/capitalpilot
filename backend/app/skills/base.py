"""Skill contract and registry. New skills register themselves; the orchestrator never changes."""
from __future__ import annotations

import time
from typing import Any, ClassVar

from pydantic import BaseModel, ValidationError


class SkillResult(BaseModel):
    status: str  # completed | needs_input | failed
    summary: str
    output: dict[str, Any] = {}
    duration_ms: int = 0
    error: str | None = None


class Skill:
    id: ClassVar[str]
    name: ClassVar[str]
    description: ClassVar[str]
    Input: ClassVar[type[BaseModel]]
    Output: ClassVar[type[BaseModel]]

    def __init__(self, services):
        self.s = services

    def execute(self, raw_input: dict) -> SkillResult:
        t0 = time.perf_counter()
        try:
            inp = self.Input.model_validate(raw_input)
        except ValidationError as e:
            return SkillResult(status="failed", summary="Input validation failed", error="; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()),
                               duration_ms=int((time.perf_counter() - t0) * 1000))
        try:
            out, summary, status = self.run(inp)
            validated = self.Output.model_validate(out)
            return SkillResult(status=status, summary=summary, output=validated.model_dump(mode="json", by_alias=True), duration_ms=int((time.perf_counter() - t0) * 1000))
        except Exception as e:  # noqa: BLE001 — surfaced to the user as a failed skill, never swallowed
            return SkillResult(status="failed", summary=f"{self.name} failed", error=str(e), duration_ms=int((time.perf_counter() - t0) * 1000))

    def run(self, inp: BaseModel) -> tuple[dict, str, str]:
        raise NotImplementedError

    @classmethod
    def describe(cls) -> dict:
        return {"id": cls.id, "name": cls.name, "description": cls.description,
                "input_schema": cls.Input.model_json_schema(), "output_schema": cls.Output.model_json_schema()}


class SkillRegistry:
    def __init__(self):
        self._skills: dict[str, type[Skill]] = {}

    def register(self, cls: type[Skill]) -> type[Skill]:
        if cls.id in self._skills:
            raise ValueError(f"Duplicate skill {cls.id}")
        self._skills[cls.id] = cls
        return cls

    def get(self, id: str) -> type[Skill]:
        return self._skills[id]

    def all(self) -> list[type[Skill]]:
        return list(self._skills.values())


registry = SkillRegistry()
