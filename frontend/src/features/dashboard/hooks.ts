import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { getDashboard, getDashboardProjects, getHome } from "@/api/dashboard";
import { getLocalToday } from "@/lib/format";
import type {
  DashboardParams,
  DashboardProjectListParams,
} from "@/types/dashboard";

export const dashboardKeys = {
  all: ["dashboard"] as const,
  home: (workspaceId: string, today: string) =>
    [...dashboardKeys.all, "home", workspaceId, today] as const,
  detail: (params: DashboardParams) =>
    [...dashboardKeys.all, "detail", params] as const,
  projects: (params: DashboardProjectListParams) =>
    [...dashboardKeys.all, "projects", params] as const,
};

export const useDashboard = (params: DashboardParams, enabled = true) =>
  useQuery({
    enabled,
    queryKey: dashboardKeys.detail(params),
    queryFn: () => getDashboard(params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });

export const useDashboardProjects = (
  params: DashboardProjectListParams,
  enabled = true,
) =>
  useQuery({
    enabled,
    queryKey: dashboardKeys.projects(params),
    queryFn: () => getDashboardProjects(params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });

export const useHome = (workspaceId: string | null) => {
  const today = getLocalToday();
  return useQuery({
    enabled: workspaceId !== null,
    queryFn: () => getHome(workspaceId ?? "", today),
    queryKey: dashboardKeys.home(workspaceId ?? "", today),
    staleTime: 30_000,
  });
};
