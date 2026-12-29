"""Deterministic project scheduling.

The model proposes durations and dependencies; only this module turns them into
calendar dates. Work is laid out on Monday-Friday days, in dependency order, with as
many parallel tracks as there are people in the workspace.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from heapq import heapify, heappop, heappush
from math import ceil


HOURS_PER_DAY = 7
# A short plan with a distant deadline is spread out, but never diluted further.
MAX_STRETCH = 2.0


class DependencyCycleError(Exception):
    """Raised when tasks wait for each other."""


@dataclass(frozen=True)
class SchedulableTask:
    order: int
    hours: int
    depends_on: tuple[int, ...] = ()
    fixed_due_date: date | None = None


@dataclass(frozen=True)
class ScheduledTask:
    start: date
    due: date


@dataclass(frozen=True)
class Schedule:
    tasks: Mapping[int, ScheduledTask]
    start: date
    end: date
    working_days_needed: int
    working_days_available: int | None
    feasible: bool
    suggested_target_date: date | None


def next_working_day(value: date) -> date:
    while value.weekday() >= 5:
        value += timedelta(days=1)
    return value


def working_days_between(start: date, end: date) -> int:
    """Count working days from start to end, both included."""

    if end < start:
        return 0
    weeks, remainder = divmod((end - start).days + 1, 7)
    return weeks * 5 + sum(
        (start + timedelta(days=offset)).weekday() < 5 for offset in range(remainder)
    )


def add_working_days(start: date, offset: int) -> date:
    """Return the working day located `offset` working days after start."""

    start = next_working_day(start)
    weeks, remainder = divmod(offset, 5)
    current = start + timedelta(weeks=weeks)
    for _ in range(remainder):
        current = next_working_day(current + timedelta(days=1))
    return current


def topological_order(dependencies: Mapping[int, Sequence[int]]) -> list[int]:
    """Order tasks after their prerequisites, preferring their original order."""

    pending = {order: set(items) for order, items in dependencies.items()}
    dependents: dict[int, list[int]] = {order: [] for order in dependencies}
    for order, items in pending.items():
        for item in items:
            dependents[item].append(order)
    ready = [order for order, items in pending.items() if not items]
    heapify(ready)
    result: list[int] = []
    while ready:
        current = heappop(ready)
        result.append(current)
        for dependent in dependents[current]:
            pending[dependent].discard(current)
            if not pending[dependent]:
                heappush(ready, dependent)
    if len(result) != len(dependencies):
        raise DependencyCycleError
    return result


def critical_tasks(tasks: Sequence[SchedulableTask]) -> set[int]:
    """Return tasks for which any delay postpones the end of the project."""

    by_order = {task.order: task for task in tasks}
    ordered = topological_order({task.order: task.depends_on for task in tasks})
    finish: dict[int, int] = {}
    for order in ordered:
        task = by_order[order]
        finish[order] = task.hours + max(
            (finish[item] for item in task.depends_on),
            default=0,
        )
    total = max(finish.values(), default=0)
    latest = {order: total for order in ordered}
    for order in reversed(ordered):
        task = by_order[order]
        for item in task.depends_on:
            latest[item] = min(latest[item], latest[order] - task.hours)
    return {order for order in ordered if latest[order] == finish[order]}


def build_schedule(
    tasks: Sequence[SchedulableTask],
    *,
    start: date,
    target: date | None,
    team_size: int,
) -> Schedule:
    if not tasks:
        raise ValueError("A schedule requires at least one task.")
    start = next_working_day(start)
    by_order = {task.order: task for task in tasks}
    ordered = topological_order({task.order: task.depends_on for task in tasks})

    tracks = [0] * max(1, team_size)
    heapify(tracks)
    spans: dict[int, tuple[int, int]] = {}
    for order in ordered:
        task = by_order[order]
        prerequisites_end = max((spans[item][1] for item in task.depends_on), default=0)
        begin = max(heappop(tracks), prerequisites_end)
        spans[order] = (begin, begin + task.hours)
        heappush(tracks, begin + task.hours)

    needed_hours = max(end for _, end in spans.values())
    needed_days = ceil(needed_hours / HOURS_PER_DAY)
    natural_end = add_working_days(start, needed_days - 1)
    available = working_days_between(start, target) if target is not None else None
    feasible = available is None or needed_days <= available

    # A deadline with no working day left cannot shape the plan at all.
    usable_target = target if available else None
    scale = 1.0
    if available and usable_target is not None:
        scale = min(available * HOURS_PER_DAY / needed_hours, MAX_STRETCH)

    scheduled: dict[int, ScheduledTask] = {}
    for order in ordered:
        task = by_order[order]
        begin_hours, end_hours = spans[order]
        first = add_working_days(start, int(begin_hours * scale / HOURS_PER_DAY))
        last = add_working_days(
            start,
            max(0, ceil(end_hours * scale / HOURS_PER_DAY - 1e-9) - 1),
        )
        first = max([first, *(scheduled[item].due for item in task.depends_on)])
        last = max(first, last)
        if (
            task.fixed_due_date is not None
            and task.fixed_due_date >= first
            and (usable_target is None or task.fixed_due_date <= usable_target)
        ):
            last = task.fixed_due_date
        if usable_target is not None:
            last = min(last, usable_target)
            first = min(first, last)
        scheduled[order] = ScheduledTask(start=first, due=last)

    return Schedule(
        tasks=scheduled,
        start=start,
        end=max(item.due for item in scheduled.values()),
        working_days_needed=needed_days,
        working_days_available=available,
        feasible=feasible,
        suggested_target_date=None if feasible else natural_end,
    )
