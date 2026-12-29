from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.workspace import Workspace
from app.models.workspace_member import WorkspaceMember, WorkspaceMemberRole
from app.models.workspace_subscription import WorkspaceSubscription
from tests.factories import (
    CreatedWorkspace,
    RegisteredUser,
    UserFactory,
    WorkspaceInvitationFactory,
    WorkspaceMemberFactory,
)


URL = "/api/v1/workspaces/ensure-default"


def ensure(client: TestClient, user: RegisteredUser, *, force: bool = False) -> dict:
    response = client.post(URL, headers=user.headers, json={"force": force})
    assert response.status_code == 200, response.text
    return response.json()


def test_requires_authentication(client: TestClient) -> None:
    assert client.post(URL, json={}).status_code == 401


def test_a_new_user_gets_one_owned_french_workspace(
    client: TestClient,
    user: RegisteredUser,
    database_session: Session,
) -> None:
    created = ensure(client, user)
    again = ensure(client, user)

    assert created["status"] == "created"
    assert created["workspace"]["name"] == "Mon espace de travail"
    assert again["status"] == "ready"
    assert again["workspace"]["id"] == created["workspace"]["id"]
    member = database_session.scalar(select(WorkspaceMember))
    assert member is not None
    assert member.role == WorkspaceMemberRole.OWNER
    assert database_session.scalar(select(func.count(WorkspaceSubscription.id))) == 1


def test_simultaneous_requests_create_a_single_workspace(
    client: TestClient,
    user: RegisteredUser,
    database_session: Session,
) -> None:
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda _: ensure(client, user), range(6)))

    assert sorted(item["status"] for item in results) == ["created"] + ["ready"] * 5
    assert len({item["workspace"]["id"] for item in results}) == 1
    assert database_session.scalar(select(func.count(Workspace.id))) == 1


def test_a_team_member_does_not_get_an_extra_workspace(
    client: TestClient,
    workspace: CreatedWorkspace,
    other_user: RegisteredUser,
    workspace_member_factory: WorkspaceMemberFactory,
) -> None:
    workspace_member_factory.create(workspace, other_user)

    result = ensure(client, other_user)

    assert result["status"] == "ready"
    assert result["workspace"]["id"] == str(workspace.id)


def test_a_pending_invitation_is_offered_before_creating_anything(
    client: TestClient,
    workspace: CreatedWorkspace,
    other_user: RegisteredUser,
    workspace_invitation_factory: WorkspaceInvitationFactory,
) -> None:
    invitation = workspace_invitation_factory.create(workspace, other_user)

    offered = ensure(client, other_user)

    assert offered["status"] == "invitation_pending"
    assert offered["workspace"] is None
    assert offered["invitations"][0]["workspace_name"] == workspace.name
    assert offered["invitations"][0]["token"] == invitation.token
    assert ensure(client, other_user, force=True)["status"] == "created"


def test_invitations_of_other_people_are_never_revealed(
    client: TestClient,
    workspace: CreatedWorkspace,
    user_factory: UserFactory,
    workspace_invitation_factory: WorkspaceInvitationFactory,
) -> None:
    workspace_invitation_factory.create(workspace, user_factory.create())

    assert ensure(client, user_factory.create())["status"] == "created"


def test_a_deliberately_deleted_workspace_is_not_silently_replaced(
    client: TestClient,
    user: RegisteredUser,
) -> None:
    workspace_id = ensure(client, user)["workspace"]["id"]
    deleted = client.delete(f"/api/v1/workspaces/{workspace_id}", headers=user.headers)
    assert deleted.status_code == 204

    result = ensure(client, user)

    assert result["status"] == "workspace_deleted"
    assert [item["id"] for item in result["recoverable"]] == [workspace_id]
    assert ensure(client, user, force=True)["status"] == "created"
