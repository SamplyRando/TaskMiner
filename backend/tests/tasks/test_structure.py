from datetime import date, timedelta

from fastapi.testclient import TestClient
import pytest

from tests.factories import (
    CreatedProject,
    CreatedWorkspace,
    ProjectFactory,
    RegisteredUser,
    TaskFactory,
    WorkspaceMemberFactory,
)


TODAY = date(2027, 1, 13)


def noon(value: date) -> str:
    return f"{value.isoformat()}T12:00:00Z"


def patch(client: TestClient, project: CreatedProject, task_id: object, **data: object):
    return client.patch(
        f"/api/v1/tasks/{task_id}",
        headers=project.owner.headers,
        json=data,
    )


def list_titles(client: TestClient, project: CreatedProject, **params: object):
    response = client.get(
        "/api/v1/tasks",
        headers=project.owner.headers,
        params={"today": TODAY.isoformat(), "sort": "position", **params},
    )
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()["items"]]


def test_blocked_state_follows_prerequisites(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
) -> None:
    first = task_factory.create(project, title="Maquettes")
    second = task_factory.create(project, title="Intégration")

    linked = patch(client, project, second.id, dependency_ids=[str(first.id)])
    assert linked.status_code == 200
    assert linked.json()["is_blocked"] is True
    assert linked.json()["dependencies"][0]["title"] == "Maquettes"
    assert list_titles(client, project, blocked=True) == ["Intégration"]

    patch(client, project, first.id, status="done")
    assert list_titles(client, project, blocked=True) == []

    patch(client, project, first.id, status="todo")
    client.delete(f"/api/v1/tasks/{first.id}", headers=project.owner.headers)
    assert list_titles(client, project, blocked=True) == []


def test_cycles_and_foreign_prerequisites_are_refused(
    client: TestClient,
    project: CreatedProject,
    project_factory: ProjectFactory,
    task_factory: TaskFactory,
) -> None:
    first, second, third = (task_factory.create(project) for _ in range(3))
    foreign = task_factory.create(project_factory.create(project.owner))
    assert (
        patch(client, project, second.id, dependency_ids=[str(first.id)]).status_code
        == 200
    )
    assert (
        patch(client, project, third.id, dependency_ids=[str(second.id)]).status_code
        == 200
    )

    cycle = patch(client, project, first.id, dependency_ids=[str(third.id)])
    itself = patch(client, project, first.id, dependency_ids=[str(first.id)])
    unknown = patch(client, project, first.id, dependency_ids=[str(foreign.id)])

    assert cycle.json()["detail"]["code"] == "task_dependency_cycle"
    assert itself.json()["detail"]["code"] == "task_dependency_cycle"
    assert unknown.json()["detail"]["code"] == "task_dependency_invalid"
    assert {cycle.status_code, itself.status_code, unknown.status_code} == {422}


def test_overdue_is_a_matter_of_calendar_days_and_ignores_done_tasks(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
) -> None:
    dates = {
        "Hier": TODAY - timedelta(days=1),
        "Aujourd’hui": TODAY,
        "Dans trois jours": TODAY + timedelta(days=3),
        "Dans un mois": TODAY + timedelta(days=30),
        "Terminée hier": TODAY - timedelta(days=1),
    }
    for title, due in dates.items():
        created = task_factory.create(project, title=title)
        patch(client, project, created.id, due_date=noon(due))
        if title.startswith("Terminée"):
            patch(client, project, created.id, status="done")

    assert list_titles(client, project, due="overdue") == ["Hier"]
    assert list_titles(client, project, due="today") == ["Aujourd’hui"]
    assert list_titles(client, project, due="upcoming") == ["Dans trois jours"]
    assert list_titles(client, project, completed=True) == ["Terminée hier"]

    home = client.get(
        "/api/v1/dashboard/home",
        headers=project.owner.headers,
        params={
            "workspace_id": str(project.workspace_id),
            "today": TODAY.isoformat(),
        },
    ).json()
    assert [home[key]["total"] for key in ("overdue", "today", "upcoming")] == [1, 1, 1]
    assert home["projects"][0]["task_count"] == 5
    assert home["projects"][0]["completed_task_count"] == 1


def test_assignee_filters(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
) -> None:
    mine = task_factory.create(project, title="À moi")
    task_factory.create(project, title="Libre")
    client.patch(
        f"/api/v1/tasks/{mine.id}/assign",
        headers=project.owner.headers,
        json={"assigned_user_id": str(project.owner.id)},
    )

    assert list_titles(client, project, unassigned=True) == ["Libre"]
    assert list_titles(client, project, assigned_user_id=str(project.owner.id)) == [
        "À moi"
    ]


def test_subtasks_estimates_and_dates_are_kept(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
) -> None:
    created = task_factory.create(project)
    updated = patch(
        client,
        project,
        created.id,
        subtasks=[{"title": "Un", "is_done": True}, {"title": "Deux"}],
        estimated_hours=12,
        start_date=noon(TODAY),
        due_date=noon(TODAY + timedelta(days=2)),
    )
    inverted = patch(client, project, created.id, start_date="2027-02-01T12:00:00Z")

    assert updated.status_code == 200
    assert [
        (item["title"], item["is_done"]) for item in updated.json()["subtasks"]
    ] == [
        ("Un", True),
        ("Deux", False),
    ]
    assert inverted.json()["detail"]["code"] == "task_dates_inverted"


def test_milestone_lifecycle_keeps_tasks(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
) -> None:
    url = f"/api/v1/projects/{project.id}/milestones"
    headers = project.owner.headers
    milestone = client.post(
        url, headers=headers, json={"name": "Recette", "phase": "Livraison"}
    ).json()
    created = task_factory.create(project)
    attached = patch(client, project, created.id, milestone_id=milestone["id"])
    assert attached.json()["milestone_name"] == "Recette"

    renamed = client.patch(
        f"{url}/{milestone['id']}", headers=headers, json={"name": "Recette validée"}
    )
    assert renamed.json()["name"] == "Recette validée"
    assert client.delete(f"{url}/{milestone['id']}", headers=headers).status_code == 204
    task = client.get(f"/api/v1/tasks/{created.id}", headers=headers).json()
    assert task["milestone_id"] is None


def test_duplicate_and_template_keep_the_structure(
    client: TestClient,
    project: CreatedProject,
    task_factory: TaskFactory,
) -> None:
    headers = project.owner.headers
    milestone = client.post(
        f"/api/v1/projects/{project.id}/milestones",
        headers=headers,
        json={"name": "Validé"},
    ).json()
    first = task_factory.create(project, title="Un")
    second = task_factory.create(project, title="Deux")
    patch(
        client,
        project,
        second.id,
        dependency_ids=[str(first.id)],
        milestone_id=milestone["id"],
        subtasks=[{"title": "Étape"}],
    )

    duplicate = client.post(
        f"/api/v1/projects/{project.id}/duplicate", headers=headers
    ).json()
    template = client.get(f"/api/v1/projects/{project.id}/template", headers=headers)
    imported = client.post(
        "/api/v1/projects/import-template",
        headers=headers,
        params={"workspace_id": str(project.workspace_id)},
        files={"file": ("modele.json", template.content, "application/json")},
    ).json()

    for copy in (duplicate, imported):
        tasks = client.get(f"/api/v1/projects/{copy['id']}/tasks", headers=headers)
        one, two = tasks.json()
        assert copy["milestones"][0]["id"] != milestone["id"]
        assert two["milestone_id"] == copy["milestones"][0]["id"]
        assert two["dependency_ids"] == [one["id"]] != [str(first.id)]
        assert two["subtasks"][0]["title"] == "Étape"


@pytest.mark.parametrize("path", ["tasks", "dashboard/home"])
def test_lists_are_isolated_between_accounts(
    client: TestClient,
    project: CreatedProject,
    other_user: RegisteredUser,
    task_factory: TaskFactory,
    path: str,
) -> None:
    task_factory.create(project, title="Confidentiel")

    response = client.get(
        f"/api/v1/{path}",
        headers=other_user.headers,
        params={"workspace_id": str(project.workspace_id)},
    )

    assert response.status_code == 200
    assert "Confidentiel" not in response.text
    assert project.name not in response.text


def test_viewers_cannot_change_the_structure(
    client: TestClient,
    workspace: CreatedWorkspace,
    other_user: RegisteredUser,
    workspace_member_factory: WorkspaceMemberFactory,
) -> None:
    from app.models.workspace_member import WorkspaceMemberRole

    created = client.post(
        "/api/v1/projects",
        headers=workspace.owner.headers,
        params={"workspace_id": str(workspace.id)},
        json={"name": "Projet"},
    ).json()
    workspace_member_factory.create(
        workspace, other_user, role=WorkspaceMemberRole.VIEWER
    )

    response = client.post(
        f"/api/v1/projects/{created['id']}/milestones",
        headers=other_user.headers,
        json={"name": "Jalon"},
    )

    assert response.status_code == 403
