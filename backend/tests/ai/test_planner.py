from datetime import date
from uuid import uuid4

import pytest

from app.ai.brief_dates import BriefDates
from app.ai.holidays import easter_sunday, french_holidays
from app.ai.planner import PlanningWindow, finalize_plan
from app.ai.provider import AIProviderResponseError
from app.ai.scheduler import (
    DependencyCycleError,
    SchedulableTask,
    add_working_days,
    build_schedule,
    working_days_between,
)
from app.ai.schemas import (
    AIGeneratedMilestone,
    AIGeneratedTask,
    AIProjectPlanDraft,
    AIProjectPlanResponse,
)
from app.models.task import TaskPriority


TODAY = date(2026, 12, 29)  # a Tuesday
NO_DATES = BriefDates(None, None, frozenset())


def task(order: int, title: str | None = None, **values: object) -> AIGeneratedTask:
    return AIGeneratedTask.model_validate(
        {
            "title": title or f"Tâche numéro {order}",
            "priority": "medium",
            "order": order,
            "estimated_hours": 7,
            **values,
        }
    )


def finalize(
    tasks: list[AIGeneratedTask],
    *,
    milestones: list[AIGeneratedMilestone] | None = None,
    start: date | None = None,
    target: date | None = None,
    team_size: int = 1,
    brief_dates: BriefDates = NO_DATES,
    **draft: object,
) -> AIProjectPlanResponse:
    return finalize_plan(
        AIProjectPlanDraft.model_validate(
            {
                "summary": "Résumé",
                "tasks": tasks,
                "milestones": milestones or [],
                "warnings": [],
                **draft,
            }
        ),
        window=PlanningWindow(TODAY, start, target),
        brief_dates=brief_dates,
        team_size=team_size,
        allowed_assignee_ids=frozenset(),
    )


def assert_coherent(plan: AIProjectPlanResponse) -> None:
    by_order = {item.order: item for item in plan.tasks}
    assert list(by_order) == list(range(1, len(plan.tasks) + 1))
    for item in plan.tasks:
        assert item.suggested_start_date is not None
        assert item.suggested_due_date is not None
        assert TODAY <= item.suggested_start_date <= item.suggested_due_date
        for order in item.depends_on:
            assert order < item.order
            prerequisite = by_order[order].suggested_due_date
            assert prerequisite is not None
            assert prerequisite <= item.suggested_start_date


def test_working_day_arithmetic_skips_weekends() -> None:
    friday = date(2027, 1, 1)
    assert add_working_days(friday, 1) == date(2027, 1, 4)
    assert add_working_days(date(2027, 1, 2), 0) == date(2027, 1, 4)
    assert add_working_days(friday, 11) == date(2027, 1, 18)
    assert working_days_between(friday, date(2027, 1, 8)) == 6
    assert working_days_between(friday, date(2026, 12, 31)) == 0


def test_dates_follow_dependencies_even_when_the_model_orders_them_badly() -> None:
    plan = finalize([task(1, depends_on=[3]), task(2), task(3, depends_on=[2])])

    assert [item.title for item in plan.tasks] == [
        "Tâche numéro 2",
        "Tâche numéro 3",
        "Tâche numéro 1",
    ]
    assert_coherent(plan)
    assert plan.start_date == TODAY
    assert any("estimation" in warning for warning in plan.warnings)


def test_circular_unknown_and_self_dependencies_are_repaired() -> None:
    plan = finalize(
        [
            task(1, depends_on=[1, 99, 2]),
            task(2, depends_on=[3]),
            task(3, depends_on=[1]),
        ]
    )

    assert len(plan.tasks) == 3
    assert sum(len(item.depends_on) for item in plan.tasks) == 2
    assert_coherent(plan)


def test_duplicates_and_filler_are_removed_without_breaking_links() -> None:
    plan = finalize(
        [
            task(1, "Valider le périmètre"),
            task(2, "  VALIDER le perimetre ! "),
            task(3, "Contacter les fournisseurs", depends_on=[2]),
            task(4, "Développer le site", depends_on=[3]),
        ]
    )

    assert [item.title for item in plan.tasks] == [
        "Valider le périmètre",
        "Développer le site",
    ]
    assert plan.tasks[1].depends_on == [1]


def test_ambiguous_task_numbers_drop_links_but_keep_tasks() -> None:
    plan = finalize([task(1, "Première"), task(1, "Seconde", depends_on=[1])])

    assert [item.order for item in plan.tasks] == [1, 2]
    assert plan.tasks[1].depends_on == []


def test_an_empty_plan_is_rejected() -> None:
    with pytest.raises(AIProviderResponseError):
        finalize([task(1, "Find partners")])


def test_a_realistic_deadline_is_respected() -> None:
    target = date(2027, 1, 19)
    plan = finalize(
        [task(1), task(2, depends_on=[1]), task(3, depends_on=[2])],
        target=target,
    )

    assert plan.schedule is not None
    assert plan.schedule.feasible is True
    assert plan.schedule.suggested_target_date is None
    assert all(
        item.suggested_due_date and item.suggested_due_date <= target
        for item in plan.tasks
    )
    assert_coherent(plan)


def test_an_unrealistic_deadline_is_reported_with_an_alternative() -> None:
    target = date(2026, 12, 31)
    plan = finalize(
        [task(1, estimated_hours=35), task(2, estimated_hours=35, depends_on=[1])],
        target=target,
    )

    assert plan.schedule is not None
    assert plan.schedule.feasible is False
    assert plan.schedule.working_days_needed == 10
    assert plan.schedule.working_days_available == 3
    assert plan.schedule.suggested_target_date == date(2027, 1, 11)
    assert max(item.suggested_due_date or TODAY for item in plan.tasks) <= target
    assert_coherent(plan)


def test_a_deadline_already_passed_never_produces_past_dates() -> None:
    plan = finalize([task(1), task(2, depends_on=[1])], target=date(2026, 12, 1))

    assert plan.schedule is not None
    assert plan.schedule.feasible is False
    assert plan.schedule.suggested_target_date == date(2026, 12, 30)
    assert_coherent(plan)


def test_a_past_start_is_moved_to_today_and_explained() -> None:
    plan = finalize([task(1)], start=date(2026, 12, 1))

    assert plan.start_date == TODAY
    assert any("aujourd’hui" in warning for warning in plan.warnings)


def test_the_brief_wins_over_the_model_and_the_form_wins_over_the_brief() -> None:
    brief = BriefDates(None, date(2027, 2, 1), frozenset({date(2027, 2, 1)}))
    read = finalize([task(1)], brief_dates=brief, target_date=date(2030, 1, 1))
    chosen = finalize([task(1)], brief_dates=brief, target=date(2027, 3, 1))

    assert read.target_date == date(2027, 2, 1)
    assert chosen.target_date == date(2027, 3, 1)


def test_a_fixed_day_is_kept_only_when_the_brief_mentions_it() -> None:
    fixed = date(2027, 1, 14)
    dated = task(1, suggested_due_date=fixed)

    kept = finalize([dated], brief_dates=BriefDates(None, None, frozenset({fixed})))
    ignored = finalize([dated])

    assert kept.tasks[0].suggested_due_date == fixed
    assert ignored.tasks[0].suggested_due_date == TODAY


def test_not_everything_can_be_urgent() -> None:
    plan = finalize(
        [
            task(order, priority="urgent", depends_on=[order - 1] if order > 1 else [])
            for order in range(1, 9)
        ]
    )

    priorities = [item.priority for item in plan.tasks]
    assert priorities.count(TaskPriority.URGENT) == 2
    assert priorities.count(TaskPriority.HIGH) == 2
    assert priorities.count(TaskPriority.MEDIUM) == 4


def test_milestones_are_dated_by_their_last_task_and_accept_phase_names() -> None:
    plan = finalize(
        [
            task(1, milestone="Cadrage"),
            task(2, milestone="Site en ligne", depends_on=[1]),
            task(3, milestone="Jalon inconnu"),
        ],
        milestones=[
            AIGeneratedMilestone(name="Périmètre validé", phase="Cadrage", order=1),
            AIGeneratedMilestone(name="Site en ligne", phase="Livraison", order=2),
            AIGeneratedMilestone(name="Jamais utilisé", order=3),
        ],
    )

    assert [item.milestone for item in plan.tasks] == [
        "Périmètre validé",
        "Site en ligne",
        # An unknown name follows the nearest work instead of leaving the plan.
        "Site en ligne",
    ]
    assert [item.name for item in plan.milestones] == [
        "Périmètre validé",
        "Site en ligne",
    ]
    assert plan.milestones[0].suggested_due_date == plan.tasks[0].suggested_due_date


def test_a_team_works_in_parallel() -> None:
    tasks = [SchedulableTask(order, 14) for order in range(1, 5)]
    alone = build_schedule(tasks, start=TODAY, target=None, team_size=1)
    team = build_schedule(tasks, start=TODAY, target=None, team_size=4)

    assert alone.working_days_needed == 8
    assert team.working_days_needed == 2


def test_the_scheduler_refuses_cycles() -> None:
    with pytest.raises(DependencyCycleError):
        build_schedule(
            [SchedulableTask(1, 7, (2,)), SchedulableTask(2, 7, (1,))],
            start=TODAY,
            target=None,
            team_size=1,
        )


def test_unknown_assignees_are_dropped() -> None:
    plan = finalize([task(1, suggested_assignee_id=uuid4())])

    assert plan.tasks[0].suggested_assignee_id is None


def test_french_holidays_are_known_without_any_service() -> None:
    assert easter_sunday(2027) == date(2027, 3, 28)
    assert easter_sunday(2030) == date(2030, 4, 21)
    assert sorted(french_holidays(2027)) == [
        date(2027, 1, 1),
        date(2027, 3, 29),
        date(2027, 5, 1),
        date(2027, 5, 6),
        date(2027, 5, 8),
        date(2027, 5, 17),
        date(2027, 7, 14),
        date(2027, 8, 15),
        date(2027, 11, 1),
        date(2027, 11, 11),
        date(2027, 12, 25),
    ]


def test_holidays_are_skipped_only_when_the_calendar_asks_for_it() -> None:
    tasks = [SchedulableTask(1, 35)]
    plain = build_schedule(tasks, start=TODAY, target=None, team_size=1)
    french = build_schedule(tasks, start=TODAY, target=None, team_size=1, holidays="FR")

    assert plain.end == date(2027, 1, 4)
    assert french.end == date(2027, 1, 5)
    assert french.holidays == (date(2027, 1, 1),)
    assert plain.holidays == ()
    assert working_days_between(TODAY, date(2027, 1, 4), "FR") == 4


def test_a_fixed_day_does_not_squeeze_the_work_that_follows() -> None:
    schedule = build_schedule(
        [
            SchedulableTask(1, 20),
            SchedulableTask(2, 8, (1,), fixed_due_date=date(2027, 1, 29)),
            SchedulableTask(3, 24, (2,)),
            SchedulableTask(4, 6, (3,), duration_days=5),
        ],
        start=date(2027, 1, 4),
        target=date(2027, 2, 26),
        team_size=1,
    )

    assert schedule.feasible
    assert schedule.tasks[2].start == schedule.tasks[2].due == date(2027, 1, 29)
    assert schedule.tasks[3].start == date(2027, 2, 1)
    assert working_days_between(schedule.tasks[3].start, schedule.tasks[3].due) >= 4
    printing = schedule.tasks[4]
    assert working_days_between(printing.start, printing.due) == 5


def test_an_event_lasts_its_day_and_the_review_comes_after() -> None:
    event = date(2027, 3, 18)
    plan = finalize(
        [
            task(1, estimated_hours=20),
            task(2, depends_on=[1], suggested_due_date=event, estimated_hours=10),
            task(3, depends_on=[2]),
        ],
        # No deadline wording: the event itself is the target.
        brief_dates=BriefDates(None, None, frozenset({event})),
    )

    assert plan.target_date == event
    assert plan.schedule is not None and plan.schedule.feasible
    assert plan.tasks[1].suggested_start_date == event
    assert plan.tasks[1].suggested_due_date == event
    assert plan.tasks[2].suggested_start_date is not None
    assert plan.tasks[2].suggested_start_date > event
    assert [(item.order, item.due_date) for item in plan.fixed_dates] == [(2, event)]


def test_an_event_can_happen_on_a_weekend() -> None:
    saturday = date(2027, 1, 16)
    schedule = build_schedule(
        [
            SchedulableTask(1, 14),
            SchedulableTask(2, 8, (1,), fixed_due_date=saturday),
            SchedulableTask(3, 7, (2,)),
        ],
        start=TODAY,
        target=saturday,
        team_size=1,
    )

    assert schedule.feasible
    assert schedule.tasks[2].start == schedule.tasks[2].due == saturday
    assert schedule.tasks[3].start == date(2027, 1, 18)


def test_a_fixed_day_that_cannot_be_met_is_explained() -> None:
    imposed = date(2026, 12, 31)
    plan = finalize(
        [
            task(1, estimated_hours=35),
            task(2, "Valider les textes", depends_on=[1], suggested_due_date=imposed),
        ],
        target=date(2027, 3, 1),
        brief_dates=BriefDates(None, None, frozenset({imposed})),
    )

    assert plan.tasks[1].suggested_due_date != imposed
    assert any(
        "« Valider les textes » est attendu le 31/12/2026" in item
        for item in plan.warnings
    )


def test_waiting_keeps_nobody_busy() -> None:
    schedule = build_schedule(
        [
            SchedulableTask(1, 7, duration_days=20),
            SchedulableTask(2, 14),
        ],
        start=date(2027, 1, 4),
        target=None,
        team_size=1,
    )

    assert schedule.tasks[1].due == date(2027, 1, 29)
    assert schedule.tasks[2].due == date(2027, 1, 6)
    assert schedule.working_days_needed == 20


def test_people_named_by_the_brief_work_in_parallel() -> None:
    tasks = [task(order) for order in range(1, 5)]

    assert finalize(tasks).schedule.team_size == 1  # type: ignore[union-attr]
    plan = finalize(tasks, people_count=4)
    assert plan.schedule is not None
    assert plan.schedule.team_size == 4
    assert plan.schedule.working_days_needed == 1


def test_indirect_prerequisites_are_not_repeated() -> None:
    plan = finalize(
        [task(1), task(2, depends_on=[1]), task(3, depends_on=[1, 2])],
    )

    assert plan.tasks[2].depends_on == [2]


def test_questions_lose_their_redundant_label() -> None:
    plan = finalize(
        [task(1)],
        questions=["À confirmer : quel est le budget ?", "Qui valide ? À confirmer."],
    )

    assert plan.questions == ["Quel est le budget ?", "Qui valide ?"]
