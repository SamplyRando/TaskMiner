import asyncio
from datetime import date
from uuid import uuid4

from app.ai.mock_provider import MockAIProvider
from app.ai.schemas import AIProjectPlanRequest, AIProjectPlanDraft
from app.models.task import TaskPriority


def build_request(**overrides: object) -> AIProjectPlanRequest:
    values: dict[str, object] = {
        "workspace_id": uuid4(),
        "prompt": "Prepare the launch of our mobile application before September.",
    }
    values.update(overrides)
    return AIProjectPlanRequest.model_validate(values)


def generate(request: AIProjectPlanRequest) -> AIProjectPlanDraft:
    return asyncio.run(MockAIProvider().generate_project_plan(request)).value


def test_mock_provider_is_deterministic() -> None:
    request = build_request(target_date=date(2026, 9, 1))

    first = generate(request)
    second = generate(request)

    assert first == second
    assert first.model_dump() == second.model_dump()


def test_mock_provider_returns_valid_priorities_and_stable_ordering() -> None:
    response = generate(build_request())

    assert [task.order for task in response.tasks] == list(
        range(1, len(response.tasks) + 1)
    )
    names = {milestone.name for milestone in response.milestones}
    assert {task.milestone for task in response.tasks} == names
    assert {task.priority for task in response.tasks} <= set(TaskPriority)
    assert response.tasks[0].title == "Define launch scope"
    assert response.tasks[-1].title == "Publish release"


def test_mock_provider_adapts_to_a_french_brief() -> None:
    response = generate(
        build_request(
            prompt=(
                "Je dois créer un site e-commerce pour un client, avec une livraison "
                "prévue dans trois semaines."
            )
        )
    )

    assert response.title == "Création du site internet"
    assert response.target_date is not None
    assert response.questions == []
    assert any(task.subtasks for task in response.tasks)


def test_mock_provider_asks_questions_when_the_brief_is_too_short() -> None:
    response = generate(build_request(prompt="Organiser un événement"))

    assert response.title == "Organisation de l’événement"
    assert len(response.questions) == 3


def test_mock_provider_supports_a_general_project_brief() -> None:
    response = generate(
        build_request(prompt="Organize our customer onboarding process and handoff.")
    )

    assert response.tasks[0].title == "Clarify project scope"
    assert response.tasks[-1].title == "Complete project handoff"
    assert "starting plan" in response.summary
