import { memo, useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  chartAxisProps,
  chartColors,
  chartGridProps,
  chartStatusColors,
  chartTooltipProps,
} from "@/lib/chart-theme";
import type {
  DashboardPriorityItem,
  DashboardStatusItem,
  DashboardTrendPoint,
  DashboardTrends,
} from "@/types/dashboard";

const statusLabels = {
  done: "Terminées",
  in_progress: "En cours",
  todo: "En attente",
} as const;

const priorityLabels = {
  high: "Haute",
  low: "Basse",
  medium: "Moyenne",
  urgent: "Urgente",
} as const;

type DashboardChartsProps = {
  periodLabel: string;
  priorities: DashboardPriorityItem[];
  statuses: DashboardStatusItem[];
  trends: DashboardTrends;
};

const formatTrend = (trend: DashboardTrendPoint[]) =>
  trend.map((item) => ({
    count: item.count,
    date: new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
    }).format(new Date(`${item.date}T00:00:00Z`)),
  }));

const TrendChart = memo(function TrendChart({
  color,
  description,
  items,
  title,
}: {
  color: string;
  description: string;
  items: DashboardTrendPoint[];
  title: string;
}) {
  const data = useMemo(() => formatTrend(items), [items]);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="h-72 min-w-0" aria-label={title} role="img">
        <ResponsiveContainer height="100%" width="100%">
          <LineChart data={data} margin={{ left: -20, right: 8 }}>
            <CartesianGrid {...chartGridProps} />
            <XAxis
              {...chartAxisProps}
              dataKey="date"
              fontSize={11}
              minTickGap={20}
            />
            <YAxis {...chartAxisProps} allowDecimals={false} fontSize={12} />
            <Tooltip
              {...chartTooltipProps}
              cursor={{ stroke: "var(--border-strong)" }}
            />
            <Line
              dataKey="count"
              dot={false}
              isAnimationActive={false}
              stroke={color}
              strokeWidth={3}
              type="monotone"
            />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
});

export const DashboardCharts = memo(function DashboardCharts({
  periodLabel,
  priorities,
  statuses,
  trends,
}: DashboardChartsProps) {
  const statusData = useMemo(
    () =>
      statuses.map((item) => ({
        fill: chartStatusColors[item.status],
        name: statusLabels[item.status],
        value: item.count,
      })),
    [statuses],
  );
  const priorityData = useMemo(
    () =>
      priorities.map((item) => ({
        count: item.count,
        name: priorityLabels[item.priority],
      })),
    [priorities],
  );

  return (
    <section aria-labelledby="dashboard-charts-title" className="space-y-4">
      <div>
        <h2 className="text-section-title" id="dashboard-charts-title">
          Évolution temporelle
        </h2>
        <p className="text-muted-foreground text-sm">
          Tendances consolidées sur {periodLabel}.
        </p>
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <TrendChart
          color={chartColors.amethyst}
          description="Nouvelles tâches par jour."
          items={trends.task_creations}
          title="Création des tâches"
        />
        <TrendChart
          color={chartColors.jade}
          description="Tâches passées au statut terminé."
          items={trends.task_completions}
          title="Tâches terminées"
        />
        <TrendChart
          color={chartColors.amber}
          description="Volume quotidien des tâches restant à traiter."
          items={trends.backlog}
          title="Évolution des tâches ouvertes"
        />
        <TrendChart
          color={chartColors.cobalt}
          description="Nouveaux espaces de travail par jour."
          items={trends.workspace_creations}
          title="Espaces de travail créés"
        />
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">Répartition des statuts</CardTitle>
            <CardDescription>Part de chaque état.</CardDescription>
          </CardHeader>
          <CardContent className="h-72 min-w-0">
            <ResponsiveContainer height="100%" width="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  dataKey="value"
                  innerRadius={52}
                  nameKey="name"
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="var(--card)"
                />
                <Tooltip {...chartTooltipProps} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">
              Répartition des priorités
            </CardTitle>
            <CardDescription>Tâches par criticité.</CardDescription>
          </CardHeader>
          <CardContent className="h-72 min-w-0">
            <ResponsiveContainer height="100%" width="100%">
              <BarChart data={priorityData} margin={{ left: -20 }}>
                <CartesianGrid {...chartGridProps} />
                <XAxis {...chartAxisProps} dataKey="name" fontSize={12} />
                <YAxis
                  {...chartAxisProps}
                  allowDecimals={false}
                  fontSize={12}
                />
                <Tooltip
                  {...chartTooltipProps}
                  cursor={{ fill: "var(--muted)" }}
                />
                <Bar
                  dataKey="count"
                  fill={chartColors.amethyst}
                  isAnimationActive={false}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </section>
  );
});
