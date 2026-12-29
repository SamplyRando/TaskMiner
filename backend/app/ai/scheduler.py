"""Deterministic project scheduling.

The model proposes durations and dependencies; only this module turns them into
calendar dates. Work is laid out on working days, in dependency order, with as many
parallel tracks as there are people. Two kinds of tasks are special:

- a task fixed by the brief happens on its day, whatever the pace of the others;
- a task with an elapsed duration (printing, delivery, approval) lasts at least that
  many working days without keeping anybody busy meanwhile.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from heapq import heapify, heappop, heappush
from math import ceil

from app.ai.holidays import HolidayCalendarCode, is_holiday


HOURS_PER_DAY = 7
# A short plan with a distant deadline is spread out, but never diluted further.
_COMFORTABLE_SCALES = (2.0, 1.75, 1.5, 1.25, 1.1, 1.0)
_COMPRESSED_SCALES = tuple(step / 20 for step in range(19, 0, -1))
_EPSILON = 1e-9


class DependencyCycleError(Exception):
    """Raised when tasks wait for each other."""


@dataclass(frozen=True)
class SchedulableTask:
    order: int
    hours: int
    depends_on: tuple[int, ...] = ()
    fixed_due_date: date | None = None
    # Minimum elapsed working days, when waiting matters more than effort.
    duration_days: int | None = None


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
    # Tasks that cannot happen on the day the brief gave them.
    missed_fixed_dates: tuple[int, ...] = ()
    holidays: tuple[date, ...] = ()


def is_working_day(value: date, holidays: HolidayCalendarCode = "none") -> bool:
    return value.weekday() < 5 and not is_holiday(value, holidays)


def next_working_day(value: date, holidays: HolidayCalendarCode = "none") -> date:
    while not is_working_day(value, holidays):
        value += timedelta(days=1)
    return value


def working_days_between(
    start: date,
    end: date,
    holidays: HolidayCalendarCode = "none",
) -> int:
    """Count working days from start to end, both included."""

    return sum(
        is_working_day(start + timedelta(days=offset), holidays)
        for offset in range((end - start).days + 1)
    )


def add_working_days(
    start: date,
    offset: int,
    holidays: HolidayCalendarCode = "none",
) -> date:
    """Return the working day located `offset` working days after start."""

    current = next_working_day(start, holidays)
    for _ in range(offset):
        current = next_working_day(current + timedelta(days=1), holidays)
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


def _descendants(
    roots: set[int],
    ordered: Sequence[int],
    by_order: Mapping[int, SchedulableTask],
) -> set[int]:
    found: set[int] = set()
    for order in ordered:
        if any(item in roots or item in found for item in by_order[order].depends_on):
            found.add(order)
    return found


class _Tracks:
    """Working time of each person, as sorted busy intervals in hours."""

    def __init__(self, count: int) -> None:
        self.busy: list[list[tuple[float, float]]] = [[] for _ in range(max(1, count))]

    def book(self, ready: float, effort: float) -> float:
        """Reserve the earliest free interval that starts at or after `ready`."""

        best: tuple[float, int] | None = None
        for index, intervals in enumerate(self.busy):
            begin = ready
            for busy_from, busy_to in intervals:
                if begin + effort <= busy_from + _EPSILON:
                    break
                begin = max(begin, busy_to)
            if best is None or begin < best[0] - _EPSILON:
                best = (begin, index)
        assert best is not None
        begin, index = best
        self.busy[index] = sorted([*self.busy[index], (begin, begin + effort)])
        return begin


def _lay_out(
    ordered: Sequence[int],
    by_order: Mapping[int, SchedulableTask],
    *,
    team_size: int,
    scale: float,
    fixed_ends: Mapping[int, float],
) -> dict[int, tuple[float, float]]:
    """Place every task, in working hours counted from the first day."""

    tracks = _Tracks(team_size)
    spans: dict[int, tuple[float, float]] = {}
    for order in ordered:
        task = by_order[order]
        ready = max((spans[item][1] for item in task.depends_on), default=0.0)
        # Waiting time does not stretch with the pace of the team.
        elapsed = (task.duration_days or 0) * HOURS_PER_DAY * min(scale, 1.0)
        if order in fixed_ends:
            # It happens on its day: preparation has its own tasks.
            effort = task.hours * min(scale, 1.0)
            begin = max(ready, fixed_ends[order] - max(effort, elapsed))
            end = max(fixed_ends[order], begin + max(effort, elapsed))
        else:
            effort = task.hours * scale
            begin = tracks.book(ready, effort)
            # An elapsed day is a whole day: it is counted from the current one.
            begin_day = int((begin + _EPSILON) / HOURS_PER_DAY) * HOURS_PER_DAY
            end = max(begin + effort, begin_day + elapsed)
        spans[order] = (begin, end)
    return spans


def build_schedule(
    tasks: Sequence[SchedulableTask],
    *,
    start: date,
    target: date | None,
    team_size: int,
    holidays: HolidayCalendarCode = "none",
) -> Schedule:
    if not tasks:
        raise ValueError("A schedule requires at least one task.")
    start = next_working_day(start, holidays)
    by_order = {task.order: task for task in tasks}
    ordered = topological_order({task.order: task.depends_on for task in tasks})

    fixed_ends = {
        task.order: float(
            working_days_between(start, task.fixed_due_date, holidays) * HOURS_PER_DAY
        )
        for task in tasks
        if task.fixed_due_date is not None and task.fixed_due_date >= start
    }
    # What follows the delivery day itself (review of an event, monitoring of a
    # launch) cannot be expected before it.
    follow_ups = _descendants(
        {
            order
            for order in fixed_ends
            if target is not None and by_order[order].fixed_due_date == target
        },
        ordered,
        by_order,
    )

    def lay_out(scale: float) -> dict[int, tuple[float, float]]:
        return _lay_out(
            ordered,
            by_order,
            team_size=team_size,
            scale=scale,
            fixed_ends=fixed_ends,
        )

    def main_end(spans: Mapping[int, tuple[float, float]]) -> float:
        return max(end for order, (_, end) in spans.items() if order not in follow_ups)

    def missed(spans: Mapping[int, tuple[float, float]]) -> list[int]:
        return [
            order
            for order, fixed_end in fixed_ends.items()
            if spans[order][1] > fixed_end + _EPSILON
        ]

    natural = lay_out(1.0)
    needed_days = max(1, ceil(main_end(natural) / HOURS_PER_DAY - _EPSILON))
    natural_end = add_working_days(start, needed_days - 1, holidays)
    available = (
        working_days_between(start, target, holidays) if target is not None else None
    )
    feasible = available is None or needed_days <= available

    spans = natural
    if available:
        limit = available * HOURS_PER_DAY + _EPSILON
        if feasible:
            for scale in _COMFORTABLE_SCALES:
                candidate = lay_out(scale)
                if main_end(candidate) <= limit and not missed(candidate):
                    spans = candidate
                    break
        else:
            for scale in _COMPRESSED_SCALES:
                spans = lay_out(scale)
                if main_end(spans) <= limit:
                    break

    missed_orders = missed(spans)
    # A deadline with no working day left cannot shape the plan at all.
    usable_target = target if available else None
    scheduled: dict[int, ScheduledTask] = {}
    for order in ordered:
        task = by_order[order]
        begin, end = spans[order]
        first = add_working_days(
            start, int((begin + _EPSILON) / HOURS_PER_DAY), holidays
        )
        last = add_working_days(
            start,
            max(0, ceil(end / HOURS_PER_DAY - _EPSILON) - 1),
            holidays,
        )
        if order in fixed_ends and order not in missed_orders:
            assert task.fixed_due_date is not None
            last = task.fixed_due_date
            if (task.duration_days or 0) <= 1 and task.hours <= 2 * HOURS_PER_DAY:
                # An event, a launch or a validation is a day, not a period.
                first = last
        first = max([first, *(scheduled[item].due for item in task.depends_on)])
        last = max(first, last)
        if usable_target is not None and order not in follow_ups:
            last = min(last, usable_target)
            first = min(first, last)
        scheduled[order] = ScheduledTask(start=first, due=last)

    project_end = max(item.due for item in scheduled.values())
    return Schedule(
        tasks=scheduled,
        start=start,
        end=project_end,
        working_days_needed=needed_days,
        working_days_available=available,
        feasible=feasible,
        suggested_target_date=None if feasible else natural_end,
        missed_fixed_dates=tuple(sorted(missed_orders)),
        holidays=tuple(
            day
            for offset in range((project_end - start).days + 1)
            if is_holiday(day := start + timedelta(days=offset), holidays)
            and day.weekday() < 5
        ),
    )
