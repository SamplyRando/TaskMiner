from collections import Counter

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.commands import product_funnel
from app.models.product_event import ProductEvent
from tests.factories import CreatedProject, TaskFactory, UserFactory


def recorded(session: Session) -> Counter[str]:
    session.expire_all()
    return Counter(session.scalars(select(ProductEvent.name)).all())


def test_the_funnel_counts_each_real_success_once(
    client: TestClient,
    user_factory: UserFactory,
    database_session: Session,
) -> None:
    user = user_factory.create()
    for _ in range(3):
        client.post("/api/v1/workspaces/ensure-default", headers=user.headers, json={})
    workspaces = client.get("/api/v1/workspaces", headers=user.headers).json()
    params = {"workspace_id": workspaces[0]["id"]}
    projects = [
        client.post(
            "/api/v1/projects",
            headers=user.headers,
            params=params,
            json={"name": name},
        ).json()
        for name in ("Un", "Deux")
    ]
    task = client.post(
        f"/api/v1/projects/{projects[0]['id']}/tasks",
        headers=user.headers,
        json={"title": "Tâche"},
    ).json()
    for status in ("in_progress", "done", "todo", "done"):
        client.patch(
            f"/api/v1/tasks/{task['id']}",
            headers=user.headers,
            json={"status": status},
        )

    events = recorded(database_session)

    assert events["signup_completed"] == 1
    assert events["workspace_created"] == 1
    assert events["project_created"] == 2
    assert events["onboarding_completed"] == 1
    assert events["first_task_completed"] == 1


def test_generation_outcomes_are_told_apart(
    client: TestClient,
    project: CreatedProject,
    database_session: Session,
) -> None:
    client.post(
        "/api/v1/ai/project-plan",
        headers=project.owner.headers,
        json={
            "workspace_id": str(project.workspace_id),
            "prompt": "Créer un site pour un client",
        },
    )

    events = recorded(database_session)
    assert events["ai_generation_started"] == 1
    assert events["ai_generation_completed"] == 1
    assert events["ai_generation_failed"] == 0


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"name": "landing_page_view"}, 204),
        ({"name": "subscription_activated"}, 422),
        ({"name": "landing_page_view", "brief": "secret"}, 422),
    ],
)
def test_visitors_can_only_send_known_names(
    client: TestClient,
    payload: dict[str, str],
    expected: int,
) -> None:
    response = client.post("/api/v1/product-events/public", json=payload)

    assert response.status_code == expected


def test_clicks_require_an_account(client: TestClient) -> None:
    response = client.post("/api/v1/product-events", json={"name": "upgrade_clicked"})

    assert response.status_code == 401


def test_the_table_cannot_hold_content(database_session: Session) -> None:
    assert {column.name for column in ProductEvent.__table__.columns} == {
        "id",
        "name",
        "user_id",
        "dedupe_key",
        "created_at",
    }


def test_the_report_is_readable(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr("sys.argv", ["product_funnel", "--days", "7"])

    product_funnel.main()

    output = capsys.readouterr().out
    assert "Premier projet créé" in output
    assert "Abonnements Pro activés" in output
