import { apiClient } from "@/api/client";
import type {
  DashboardData,
  DashboardParams,
  DashboardProjectListParams,
  DashboardRecentProjectPage,
  HomeData,
} from "@/types/dashboard";

export const getDashboard = async (
  params: DashboardParams,
): Promise<DashboardData> => {
  const response = await apiClient.get<DashboardData>("/dashboard", {
    params,
  });
  return response.data;
};

export const getDashboardProjects = async (
  params: DashboardProjectListParams,
): Promise<DashboardRecentProjectPage> => {
  const response = await apiClient.get<DashboardRecentProjectPage>(
    "/dashboard/projects",
    { params },
  );
  return response.data;
};

export const getHome = async (
  workspaceId: string,
  today: string,
): Promise<HomeData> => {
  const response = await apiClient.get<HomeData>("/dashboard/home", {
    params: { today, workspace_id: workspaceId },
  });
  return response.data;
};
