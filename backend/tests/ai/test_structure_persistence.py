"""Generation -> review -> application -> database -> reading, end to end."""

from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.mock_provider import MockAIProvider
from app.ai.provider import (
    AIProviderResponseError,
    AIProviderResult,
    AIProviderUsage,
)
from app.ai.schemas import (
    AIProjectPlanDraft,
    AIProjectPlanningContext,
    AIProjectPlanRequest,
)
from app.api.deps import get_ai_provider_dependency
from app.main import app
from app.models.ai_usage_event import AIUsageEvent
from app.models.project import Project
from app.models.project_milestone import ProjectMilestone
from app.models.task_structure import TaskDependency
from tests.factories import (
    CreatedWorkspace,
    RegisteredUser,
    WorkspaceMemberFactory,
)


BRIEF = (
    "Je dois créer un site e-commerce pour un client, avec un catalogue, un système "
    "de paiement et une livraison prévue dans trois semaines."
)


def generate(client: TestClient, workspace: CreatedWorkspace, prompt: str = BRIEF):
    return client.post(
        "/api/v1/ai/project-plan",
        headers=workspace.owner.headers,
        json={"workspace_id": str(workspace.id), "prompt": prompt},
    )


def approval(workspace: CreatedWorkspace, plan: dict) -> dict:
    """Mirror what the review screen submits."""

    def noon(value: str) -> str:
        return f"{value}T12:00:00Z"

    return {
        "workspace_id": str(workspace.id),
        "project": {
            "name": plan["title"],
            "description": plan["summary"],
            "objectives": plan["objectives"],
            "start_date": noon(plan["start_date"]),
            "due_date": noon(plan["target_date"]),
        },
        "milestones": [
            {
                "name": item["name"],
                "phase": item["phase"],
                "due_date": noon(item["suggested_due_date"]),
            }
            for item in plan["milestones"]
        ],
        "tasks": [
            {
                "source_order": item["order"],
                "title": item["title"],
                "description": item["description"],
                "priority": item["priority"],
                "start_date": noon(item["suggested_start_date"]),
                "due_date": noon(item["suggested_due_date"]),
                "estimated_hours": item["estimated_hours"],
                "milestone": item["milestone"],
                "depends_on": item["depends_on"],
                "subtasks": [{"title": title} for title in item["subtasks"]],
            }
            for item in plan["tasks"]
        ],
        "source_task_count": len(plan["tasks"]),
        "idempotency_key": str(uuid4()),
    }


def test_the_whole_structure_survives_from_draft_to_database(
    client: TestClient,
    workspace: CreatedWorkspace,
) -> None:
    headers = workspace.owner.headers
    plan = generate(client, workspace).json()
    applied = client.post(
        "/api/v1/ai/project-plan/apply",
        headers=headers,
        json=approval(workspace, plan),
    )

    assert applied.status_code == 200, applied.text
    result = applied.json()
    assert result["created_milestone_count"] == len(plan["milestones"]) == 4
    assert result["created_dependency_count"] == sum(
        len(item["depends_on"]) for item in plan["tasks"]
    )
    assert result["warnings"] == []

    project = client.get(
        f"/api/v1/projects/{result['project_id']}", headers=headers
    ).json()
    tasks = client.get(
        f"/api/v1/projects/{result['project_id']}/tasks", headers=headers
    ).json()

    assert project["objectives"] == plan["objectives"]
    assert project["start_date"][:10] == plan["start_date"]
    assert project["task_count"] == len(plan["tasks"])
    assert [(item["name"], item["phase"]) for item in project["milestones"]] == [
        (item["name"], item["phase"]) for item in plan["milestones"]
    ]
    assert [item["title"] for item in tasks] == [
        item["title"] for item in plan["tasks"]
    ]
    titles = {item["order"]: item["title"] for item in plan["tasks"]}
    for stored, proposed in zip(tasks, plan["tasks"], strict=True):
        assert stored["milestone_name"] == proposed["milestone"]
        assert stored["estimated_hours"] == proposed["estimated_hours"]
        assert stored["start_date"][:10] == proposed["suggested_start_date"]
        assert stored["due_date"][:10] == proposed["suggested_due_date"]
        assert [item["title"] for item in stored["subtasks"]] == proposed["subtasks"]
        assert {item["title"] for item in stored["dependencies"]} == {
            titles[order] for order in proposed["depends_on"]
        }
        assert stored["is_blocked"] is bool(proposed["depends_on"])


def test_a_failure_leaves_no_partial_project(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.repositories.ai_plan_application import AIPlanApplicationRepository

    payload = approval(workspace, generate(client, workspace).json())

    def explode(*args: object, **kwargs: object) -> None:
        raise RuntimeError("database lost")

    monkeypatch.setattr(AIPlanApplicationRepository, "complete", explode)
    with pytest.raises(RuntimeError):
        client.post(
            "/api/v1/ai/project-plan/apply",
            headers=workspace.owner.headers,
            json=payload,
        )

    for model in (Project, ProjectMilestone, TaskDependency):
        assert database_session.scalar(select(func.count()).select_from(model)) == 0


@pytest.mark.parametrize(
    "mutation",
    [
        lambda payload: payload["tasks"][0].update(depends_on=[2]),
        lambda payload: payload["tasks"][1].update(depends_on=[99]),
        lambda payload: payload["tasks"][0].update(dependency_ids=[str(uuid4())]),
        lambda payload: payload["milestones"].append(payload["milestones"][0]),
        lambda payload: payload["tasks"][0].update(start_date="2030-01-01T12:00:00Z"),
    ],
)
def test_incoherent_approvals_are_rejected(
    client: TestClient,
    workspace: CreatedWorkspace,
    mutation,
) -> None:
    payload = approval(workspace, generate(client, workspace).json())
    mutation(payload)

    response = client.post(
        "/api/v1/ai/project-plan/apply",
        headers=workspace.owner.headers,
        json=payload,
    )

    assert response.status_code == 422


def test_dates_set_against_dependencies_are_reported_not_blocked(
    client: TestClient,
    workspace: CreatedWorkspace,
) -> None:
    payload = approval(workspace, generate(client, workspace).json())
    first = payload["tasks"][0]
    payload["tasks"][-1]["depends_on"] = [1]
    payload["tasks"][-1]["start_date"] = None
    payload["tasks"][-1]["due_date"] = "2020-01-01T12:00:00Z"

    response = client.post(
        "/api/v1/ai/project-plan/apply",
        headers=workspace.owner.headers,
        json=payload,
    )

    assert response.status_code == 200
    assert response.json()["warnings"] == [
        f"« {payload['tasks'][-1]['title']} » commence avant la fin de "
        f"« {first['title']} »."
    ]


def test_rescheduling_a_draft_never_uses_ai_credits(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
) -> None:
    response = client.post(
        "/api/v1/ai/project-plan/schedule",
        headers=workspace.owner.headers,
        json={
            "workspace_id": str(workspace.id),
            "start_date": "2027-01-04",
            "target_date": "2027-01-05",
            "tasks": [
                {"order": 1, "estimated_hours": 21},
                {"order": 2, "estimated_hours": 7, "depends_on": [1]},
            ],
        },
    )

    assert response.status_code == 200
    assert response.json()["schedule"]["feasible"] is False
    assert response.json()["schedule"]["suggested_target_date"] == "2027-01-07"

    response = client.post(
        "/api/v1/ai/project-plan/schedule",
        headers=workspace.owner.headers,
        json={
            "workspace_id": str(workspace.id),
            "start_date": "2027-03-22",
            "holiday_calendar": "FR",
            "team_size": 2,
            "tasks": [
                {"order": 1, "estimated_hours": 7, "duration_days": 6},
                {"order": 2, "estimated_hours": 7, "fixed_due_date": "2027-04-01"},
            ],
        },
    )

    # Easter Monday (29 March) is not worked.
    assert response.json()["tasks"][0]["due_date"] == "2027-03-30"
    assert response.json()["tasks"][1]["due_date"] == "2027-04-01"
    assert response.json()["schedule"]["holidays"] == ["2027-03-29"]
    assert response.json()["schedule"]["team_size"] == 2
    assert database_session.scalar(select(func.count(AIUsageEvent.id))) == 0


class RecordingProvider(MockAIProvider):
    """Fail a given number of times, then answer; remember received contexts."""

    def __init__(self, failures: int) -> None:
        self.failures = failures
        self.contexts: list[AIProjectPlanningContext | None] = []

    async def generate_project_plan(
        self,
        request: AIProjectPlanRequest,
        context: AIProjectPlanningContext | None = None,
    ) -> AIProviderResult[AIProjectPlanDraft]:
        self.contexts.append(context)
        if len(self.contexts) <= self.failures:
            error = AIProviderResponseError("truncated_response")
            error.usage = AIProviderUsage(10, 5, 15)
            raise error
        result = await super().generate_project_plan(request, context)
        return AIProviderResult(value=result.value, usage=AIProviderUsage(10, 5, 15))


def test_one_corrective_attempt_is_metered_as_a_single_request(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
) -> None:
    provider = RecordingProvider(failures=1)
    app.dependency_overrides[get_ai_provider_dependency] = lambda: provider
    try:
        response = generate(client, workspace)
    finally:
        app.dependency_overrides.pop(get_ai_provider_dependency)

    assert response.status_code == 200
    assert provider.contexts[1] is not None
    assert provider.contexts[1].previous_attempt_error == "truncated_response"
    events = database_session.scalars(select(AIUsageEvent)).all()
    assert [(event.status, event.total_tokens) for event in events] == [("success", 30)]


def test_only_people_named_in_the_brief_are_identified_to_the_provider(
    client: TestClient,
    workspace: CreatedWorkspace,
    other_user: RegisteredUser,
    workspace_member_factory: WorkspaceMemberFactory,
    database_session: Session,
) -> None:
    from app.models.user import User

    member = database_session.get(User, other_user.id)
    assert member is not None
    member.full_name = "Mariette Durandal"
    database_session.commit()
    workspace_member_factory.create(workspace, other_user)
    provider = RecordingProvider(failures=0)
    app.dependency_overrides[get_ai_provider_dependency] = lambda: provider
    try:
        generate(client, workspace)
        generate(client, workspace, BRIEF + " Mariette s’occupe des maquettes.")
    finally:
        app.dependency_overrides.pop(get_ai_provider_dependency)

    anonymous, named = provider.contexts
    assert anonymous is not None and named is not None
    assert anonymous.assignable_members == []
    assert anonymous.team_size == 2
    assert [item.display_name for item in named.assignable_members] == [
        "Mariette Durandal"
    ]
