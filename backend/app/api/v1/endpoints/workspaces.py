from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.api.deps import (
    CurrentUserDep,
    SubscriptionServiceDep,
    WorkspaceServiceDep,
)
from app.models.workspace import Workspace
from app.schemas.workspace import (
    DefaultWorkspaceRead,
    DefaultWorkspaceRequest,
    RecoverableWorkspaceRead,
    WorkspaceCreate,
    WorkspaceRead,
    WorkspaceUpdate,
)
from app.schemas.subscription import WorkspaceSubscriptionRead
from app.services.product_event import record_product_event
from app.services.subscription import (
    PlanLimitExceededError,
    WorkspaceSubscriptionAttachedError,
)
from app.services.workspace import WorkspaceNotFoundError, WorkspaceRecoveryExpiredError


router = APIRouter()


@router.post("", response_model=WorkspaceRead, status_code=status.HTTP_201_CREATED)
def create_workspace(
    data: WorkspaceCreate,
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> Workspace:
    try:
        workspace = service.create_workspace(current_user, data)
    except PlanLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=exc.as_detail(),
        ) from exc
    record_product_event(
        "workspace_created",
        user_id=current_user.id,
        dedupe_key=str(workspace.id),
    )
    return workspace


@router.post("/ensure-default", response_model=DefaultWorkspaceRead)
def ensure_default_workspace(
    data: DefaultWorkspaceRequest,
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> DefaultWorkspaceRead:
    result = service.ensure_default_workspace(current_user, force=data.force)
    if result.status == "created" and result.workspace is not None:
        record_product_event(
            "workspace_created",
            user_id=current_user.id,
            dedupe_key=str(result.workspace.id),
        )
    return result


@router.get(
    "/{workspace_id}/subscription",
    response_model=WorkspaceSubscriptionRead,
)
def get_workspace_subscription(
    workspace_id: UUID,
    current_user: CurrentUserDep,
    service: SubscriptionServiceDep,
) -> WorkspaceSubscriptionRead:
    try:
        return service.get_summary(current_user, workspace_id)
    except WorkspaceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found.",
        ) from exc


@router.get("", response_model=list[WorkspaceRead])
def list_workspaces(
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> list[Workspace]:
    return service.list_workspaces(current_user)


@router.get("/recoverable", response_model=list[RecoverableWorkspaceRead])
def list_recoverable_workspaces(
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> list[RecoverableWorkspaceRead]:
    return service.list_recoverable_workspaces(current_user)


@router.post("/{workspace_id}/restore", response_model=WorkspaceRead)
def restore_workspace(
    workspace_id: UUID,
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> Workspace:
    try:
        return service.restore_workspace(current_user, workspace_id)
    except WorkspaceNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Workspace not found.") from exc
    except WorkspaceRecoveryExpiredError as exc:
        raise HTTPException(
            status_code=410,
            detail="The 30-day workspace recovery window has expired.",
        ) from exc
    except PlanLimitExceededError as exc:
        raise HTTPException(status_code=409, detail=exc.as_detail()) from exc


@router.get("/{workspace_id}", response_model=WorkspaceRead)
def get_workspace(
    workspace_id: UUID,
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> Workspace:
    try:
        return service.get_workspace(current_user, workspace_id)
    except WorkspaceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found.",
        ) from exc


@router.patch("/{workspace_id}", response_model=WorkspaceRead)
def update_workspace(
    workspace_id: UUID,
    data: WorkspaceUpdate,
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> Workspace:
    try:
        return service.update_workspace(current_user, workspace_id, data)
    except WorkspaceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found.",
        ) from exc


@router.delete("/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace(
    workspace_id: UUID,
    current_user: CurrentUserDep,
    service: WorkspaceServiceDep,
) -> None:
    try:
        service.delete_workspace(current_user, workspace_id)
    except WorkspaceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found.",
        ) from exc
    except WorkspaceSubscriptionAttachedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=exc.as_detail(),
        ) from exc
