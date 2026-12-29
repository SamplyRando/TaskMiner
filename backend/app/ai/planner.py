"""Turn an untrusted model draft into a coherent, dated project plan."""

from collections import Counter
from datetime import date
import re
from typing import NamedTuple
import unicodedata

from app.ai.brief_dates import BriefDates
from app.ai.provider import AIProviderResponseError
from app.ai.scheduler import (
    SchedulableTask,
    Schedule,
    build_schedule,
    critical_tasks,
    topological_order,
)
from app.ai.schemas import (
    AIGeneratedMilestone,
    AIGeneratedTask,
    AIPlanSchedule,
    AIProjectPlanDraft,
    AIProjectPlanResponse,
)
from app.models.task import TaskPriority


MAX_TASKS = 50
DEFAULT_TASK_HOURS = 7
MAX_TASK_HOURS = 200
MAX_URGENT_SHARE = 0.25
MAX_ELEVATED_SHARE = 0.6

_VAGUE_TITLES = frozenset(
    {
        "check integration",
        "configure a service",
        "contact suppliers",
        "find partners",
        "prepare communication",
        "configurer un service",
        "contacter les fournisseurs",
        "preparer la communication",
        "rechercher des partenaires",
        "verifier l integration",
    }
)


class PlanningWindow(NamedTuple):
    """Dates the user asked for, before any feasibility check."""

    today: date
    start: date | None
    target: date | None


def finalize_plan(
    draft: AIProjectPlanDraft,
    *,
    window: PlanningWindow,
    brief_dates: BriefDates,
    team_size: int,
    allowed_assignee_ids: frozenset[object],
) -> AIProjectPlanResponse:
    """Repair what can be repaired, then compute priorities and dates.

    Raises AIProviderResponseError only when nothing usable is left, so a detail never
    costs the user a whole generation.
    """

    tasks = _clean_tasks(draft.tasks, allowed_assignee_ids)
    if not tasks:
        raise AIProviderResponseError("empty_plan")
    tasks = _break_cycles(tasks)
    tasks = _renumber(tasks)
    milestones, milestone_names = _clean_milestones(draft.milestones)
    tasks = [
        task.model_copy(
            update={
                "milestone": milestone_names.get(_key(task.milestone))
                if task.milestone
                else None
            }
        )
        for task in tasks
    ]
    tasks = _balance_priorities(tasks)

    warnings = list(dict.fromkeys(item.strip() for item in draft.warnings if item))
    start = window.start or brief_dates.start or draft.start_date or window.today
    if start < window.today:
        warnings.append(
            "La date de démarrage indiquée est passée : le plan commence aujourd’hui."
        )
        start = window.today
    # The form wins, then what the brief literally says, then the model's reading.
    target = window.target or brief_dates.target or draft.target_date
    if target is None:
        warnings.append(
            "Aucune date de livraison n’a été précisée : le calendrier est une "
            "estimation à partir du démarrage."
        )

    schedule = build_schedule(
        [
            SchedulableTask(
                order=task.order,
                hours=task.estimated_hours or DEFAULT_TASK_HOURS,
                depends_on=tuple(task.depends_on),
                fixed_due_date=(
                    task.suggested_due_date
                    if task.suggested_due_date in brief_dates.mentioned
                    else None
                ),
            )
            for task in tasks
        ],
        start=start,
        target=target,
        team_size=team_size,
    )
    dated_tasks = [
        task.model_copy(
            update={
                "suggested_start_date": schedule.tasks[task.order].start,
                "suggested_due_date": schedule.tasks[task.order].due,
            }
        )
        for task in tasks
    ]
    return AIProjectPlanResponse(
        title=_plan_title(draft),
        summary=draft.summary,
        objectives=_unique_texts(draft.objectives),
        start_date=schedule.start,
        target_date=target,
        tasks=dated_tasks,
        milestones=_date_milestones(milestones, dated_tasks),
        questions=_unique_texts(draft.questions),
        warnings=list(dict.fromkeys(warnings)),
        schedule=describe_schedule(
            schedule,
            target,
            sum(task.estimated_hours or DEFAULT_TASK_HOURS for task in dated_tasks),
            team_size,
        ),
    )


def describe_schedule(
    schedule: Schedule,
    target: date | None,
    total_hours: int,
    team_size: int,
) -> AIPlanSchedule:
    return AIPlanSchedule(
        start_date=schedule.start,
        end_date=schedule.end,
        requested_target_date=target,
        suggested_target_date=schedule.suggested_target_date,
        feasible=schedule.feasible,
        working_days_needed=schedule.working_days_needed,
        working_days_available=schedule.working_days_available,
        total_estimated_hours=total_hours,
        team_size=max(1, team_size),
    )


def _key(value: str | None) -> str:
    decomposed = unicodedata.normalize("NFKD", (value or "").casefold())
    plain = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(re.findall(r"\w+", plain))


def _unique_texts(values: list[str]) -> list[str]:
    unique: dict[str, str] = {}
    for value in values:
        text = value.strip()
        if text:
            unique.setdefault(_key(text), text)
    return list(unique.values())


def _plan_title(draft: AIProjectPlanDraft) -> str | None:
    title = (draft.title or "").strip().rstrip(".")
    return title or None


def _clean_tasks(
    tasks: list[AIGeneratedTask],
    allowed_assignee_ids: frozenset[object],
) -> list[AIGeneratedTask]:
    """Drop duplicates and filler while preserving the links that crossed them."""

    order_counts = Counter(task.order for task in tasks)
    if any(count > 1 for count in order_counts.values()):
        # Ambiguous references cannot be trusted: keep the tasks, drop their links.
        tasks = [
            task.model_copy(update={"order": index, "depends_on": []})
            for index, task in enumerate(tasks, start=1)
        ]

    kept: dict[int, AIGeneratedTask] = {}
    replaced_by: dict[int, list[int]] = {}
    seen: dict[str, int] = {}
    for task in sorted(tasks, key=lambda item: item.order):
        key = _key(task.title)
        if key in seen:
            replaced_by[task.order] = [seen[key]]
        elif not key or key in _VAGUE_TITLES or len(kept) >= MAX_TASKS:
            replaced_by[task.order] = list(task.depends_on)
        else:
            seen[key] = task.order
            kept[task.order] = task

    def resolve(order: int, visited: set[int]) -> set[int]:
        if order in kept:
            return {order}
        if order in visited:
            return set()
        visited.add(order)
        resolved: set[int] = set()
        for replacement in replaced_by.get(order, []):
            resolved |= resolve(replacement, visited)
        return resolved

    cleaned: list[AIGeneratedTask] = []
    for order, task in kept.items():
        dependencies: set[int] = set()
        for dependency in task.depends_on:
            dependencies |= resolve(dependency, set())
        dependencies.discard(order)
        cleaned.append(
            task.model_copy(
                update={
                    "title": task.title.strip(),
                    "depends_on": sorted(dependencies),
                    "estimated_hours": min(
                        max(task.estimated_hours or DEFAULT_TASK_HOURS, 1),
                        MAX_TASK_HOURS,
                    ),
                    "subtasks": _unique_texts(task.subtasks),
                    "suggested_assignee_id": (
                        task.suggested_assignee_id
                        if task.suggested_assignee_id in allowed_assignee_ids
                        else None
                    ),
                }
            )
        )
    return cleaned


def _break_cycles(tasks: list[AIGeneratedTask]) -> list[AIGeneratedTask]:
    """Ignore only the links that would make tasks wait for each other."""

    accepted: dict[int, list[int]] = {task.order: [] for task in tasks}

    def reaches(origin: int, destination: int) -> bool:
        pending, visited = [origin], set()
        while pending:
            current = pending.pop()
            if current == destination:
                return True
            if current not in visited:
                visited.add(current)
                pending.extend(accepted[current])
        return False

    for task in tasks:
        for dependency in task.depends_on:
            if not reaches(dependency, task.order):
                accepted[task.order].append(dependency)
    return [
        task.model_copy(update={"depends_on": accepted[task.order]}) for task in tasks
    ]


def _renumber(tasks: list[AIGeneratedTask]) -> list[AIGeneratedTask]:
    """Number tasks 1..n so that every prerequisite comes first."""

    by_order = {task.order: task for task in tasks}
    ordered = topological_order({task.order: task.depends_on for task in tasks})
    positions = {order: index for index, order in enumerate(ordered, start=1)}
    return [
        by_order[order].model_copy(
            update={
                "order": positions[order],
                "depends_on": sorted(
                    positions[item] for item in by_order[order].depends_on
                ),
            }
        )
        for order in ordered
    ]


def _clean_milestones(
    milestones: list[AIGeneratedMilestone],
) -> tuple[list[AIGeneratedMilestone], dict[str, str]]:
    """Return unique milestones and every accepted way to refer to them."""

    unique: list[AIGeneratedMilestone] = []
    names: dict[str, str] = {}
    for milestone in sorted(milestones, key=lambda item: item.order):
        key = _key(milestone.name)
        if not key or key in names:
            continue
        unique.append(milestone)
        names[key] = milestone.name
    for milestone in unique:
        if milestone.phase:
            names.setdefault(_key(milestone.phase), milestone.name)
    return unique, names


def _date_milestones(
    milestones: list[AIGeneratedMilestone],
    tasks: list[AIGeneratedTask],
) -> list[AIGeneratedMilestone]:
    """A milestone is reached when its last task is done; empty ones are dropped."""

    dated: list[tuple[date, int, AIGeneratedMilestone]] = []
    for index, milestone in enumerate(milestones):
        dates = [
            task.suggested_due_date
            for task in tasks
            if task.milestone == milestone.name and task.suggested_due_date is not None
        ]
        if dates:
            dated.append((max(dates), index, milestone))
    return [
        milestone.model_copy(update={"suggested_due_date": due, "order": position})
        for position, (due, _, milestone) in enumerate(
            sorted(dated, key=lambda item: item[:2]),
            start=1,
        )
    ]


def _balance_priorities(tasks: list[AIGeneratedTask]) -> list[AIGeneratedTask]:
    """Keep urgency meaningful: only the tasks that drive the end date stay urgent."""

    if len(tasks) < 4:
        return tasks
    critical = critical_tasks(
        [
            SchedulableTask(
                order=task.order,
                hours=task.estimated_hours or DEFAULT_TASK_HOURS,
                depends_on=tuple(task.depends_on),
            )
            for task in tasks
        ]
    )
    priorities = {task.order: task.priority for task in tasks}

    def demote(
        levels: set[TaskPriority],
        share: float,
        replacement: TaskPriority,
    ) -> None:
        concerned = [order for order, value in priorities.items() if value in levels]
        limit = max(1, int(len(tasks) * share))
        ranked = sorted(concerned, key=lambda order: (order not in critical, order))
        for order in ranked[limit:]:
            priorities[order] = replacement

    demote({TaskPriority.URGENT}, MAX_URGENT_SHARE, TaskPriority.HIGH)
    demote(
        {TaskPriority.URGENT, TaskPriority.HIGH},
        MAX_ELEVATED_SHARE,
        TaskPriority.MEDIUM,
    )
    return [
        task.model_copy(update={"priority": priorities[task.order]}) for task in tasks
    ]
