import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { queryClient } from "@/lib/query-client";
import { installSessionDataGuard } from "@/lib/session-data";
import { useAuthStore } from "@/store/auth-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import {
  authenticateStore,
  fakeUser,
  resetAuthStore,
} from "@/test/auth-fixtures";

const otherUser = { ...fakeUser, id: "00000000-0000-4000-8000-0000000000ff" };
let uninstall: () => void = () => undefined;

const leaveWork = () => {
  queryClient.setQueryData(["projects"], ["confidentiel"]);
  sessionStorage.setItem("taskminer-tasks-search", "confidentiel");
  useWorkspaceStore.setState({ activeWorkspaceId: "workspace-a" });
};

describe("session data guard", () => {
  beforeEach(() => {
    resetAuthStore();
    queryClient.clear();
    uninstall = installSessionDataGuard();
    authenticateStore(fakeUser);
    leaveWork();
  });
  afterEach(() => {
    uninstall();
    queryClient.clear();
  });

  it("clears everything on sign-out", () => {
    useAuthStore.setState({ currentUser: null, sessionExpired: false });
    expect(queryClient.getQueryData(["projects"])).toBeUndefined();
    expect(sessionStorage.getItem("taskminer-tasks-search")).toBeNull();
    expect(useWorkspaceStore.getState().activeWorkspaceId).toBeNull();
  });

  it("keeps the filters of the same person after an expired session", () => {
    useAuthStore.setState({ currentUser: null, sessionExpired: true });
    expect(queryClient.getQueryData(["projects"])).toBeUndefined();
    authenticateStore(fakeUser);
    expect(sessionStorage.getItem("taskminer-tasks-search")).toBe(
      "confidentiel",
    );
  });

  it("shows nothing of it to another account", () => {
    useAuthStore.setState({ currentUser: null, sessionExpired: true });
    authenticateStore(otherUser);
    expect(sessionStorage.getItem("taskminer-tasks-search")).toBeNull();
    expect(useWorkspaceStore.getState().activeWorkspaceId).toBeNull();
  });
});
