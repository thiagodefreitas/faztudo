import { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
} from "@tanstack/react-router";
import { ApiError, api } from "./api/client";
import { Shell } from "./components/shell";
import { RouteError, RoutePending } from "./route-status";
import { qk } from "./state/keys";
import { queryClient } from "./state/query-client";
import { sortMessages } from "./state/reduce";

export interface RouterContext {
  queryClient: QueryClient;
}

export interface ChannelSearch {
  profile?: string;
  run?: string;
  thread?: string;
  /** A message to scroll to, set by search results. */
  m?: string;
  view?: "diff" | "timeline" | "context";
}

function validateSearch(search: Record<string, unknown>): ChannelSearch {
  const result: ChannelSearch = {};
  if (typeof search.profile === "string" && search.profile) result.profile = search.profile;
  if (typeof search.run === "string" && search.run) result.run = search.run;
  if (typeof search.thread === "string" && search.thread)
    result.thread = search.thread;
  if (typeof search.m === "string" && search.m) result.m = search.m;
  if (search.view === "diff" || search.view === "timeline" || search.view === "context")
    result.view = search.view;
  return result;
}

async function withAuthRedirect<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      throw redirect({ to: "/login", replace: true });
    }
    throw error;
  }
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Shell,
  validateSearch: (search: Record<string, unknown>): { profile?: string } =>
    typeof search.profile === "string" && search.profile ? { profile: search.profile } : {},
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: lazyRouteComponent(() => import("./components/auth"), "LoginPage"),
});

const pairRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pair",
  component: lazyRouteComponent(() => import("./components/auth"), "PairPage"),
});

const devicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings/devices",
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.devices,
          queryFn: () => api.devices(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.caInfo,
          queryFn: () => api.caInfo(),
        }),
      ]),
    ),
  component: lazyRouteComponent(() => import("./components/auth"), "DevicesPage"),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.channels,
          queryFn: () => api.channels(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.org,
          queryFn: () => api.org(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.runs,
          queryFn: () => api.runs(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.approvals,
          queryFn: () => api.approvals(),
        }),
      ]),
    ),
  component: lazyRouteComponent(() => import("./components/inbox"), "InboxPage"),
});

const channelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/c/$channelId",
  validateSearch,
  loader: ({ context, params }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.channels,
          queryFn: () => api.channels(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.org,
          queryFn: () => api.org(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.lanes,
          queryFn: () => api.lanes(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.runs,
          queryFn: () => api.runs(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.approvals,
          queryFn: () => api.approvals(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.messages(params.channelId),
          queryFn: async () =>
            sortMessages(await api.messages(params.channelId, { limit: 100 })),
        }),
      ]),
    ),
  component: lazyRouteComponent(() => import("./components/channel"), "ChannelPage"),
});

const lanesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/lanes",
  validateSearch: (search: Record<string, unknown>): { lane?: string } =>
    typeof search.lane === "string" && search.lane ? { lane: search.lane } : {},
  loader: ({ context }) =>
    withAuthRedirect(() =>
      context.queryClient.ensureQueryData({
        queryKey: qk.lanes,
        queryFn: () => api.lanes(),
      }),
    ),
  component: lazyRouteComponent(() => import("./components/lanes"), "LanesPage"),
});

function validateOfficeSearch(search: Record<string, unknown>): { project?: string } {
  return typeof search.project === "string" && search.project ? { project: search.project } : {};
}

const officeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/office",
  validateSearch: validateOfficeSearch,
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.channels,
          queryFn: () => api.channels(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.org,
          queryFn: () => api.org(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.lanes,
          queryFn: () => api.lanes(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.runs,
          queryFn: () => api.runs(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.approvals,
          queryFn: () => api.approvals(),
        }),
      ]),
    ),
  component: lazyRouteComponent(
    () => import("./components/office/scene"),
    "OfficePage",
  ),
});

const office3dRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/office/3d",
  validateSearch: validateOfficeSearch,
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.channels,
          queryFn: () => api.channels(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.org,
          queryFn: () => api.org(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.lanes,
          queryFn: () => api.lanes(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.runs,
          queryFn: () => api.runs(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.approvals,
          queryFn: () => api.approvals(),
        }),
      ]),
    ),
  component: lazyRouteComponent(
    () => import("./components/office/office3d/scene3d"),
    "Office3DPage",
  ),
});

function projectLoader({ context }: { context: RouterContext }) {
  return withAuthRedirect(() =>
    Promise.all([
      context.queryClient.ensureQueryData({
        queryKey: qk.me,
        queryFn: () => api.me(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.members,
        queryFn: () => api.members(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.channels,
        queryFn: () => api.channels(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.org,
        queryFn: () => api.org(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.runs,
        queryFn: () => api.runs(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.approvals,
        queryFn: () => api.approvals(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.routines,
        queryFn: () => api.routines(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.tasks,
        queryFn: () => api.tasks(),
      }),
    ]),
  );
}

const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/p",
  loader: projectLoader,
  component: lazyRouteComponent(
    () => import("./components/project-home"),
    "ProjectsIndexPage",
  ),
});

const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/p/$handle",
  loader: projectLoader,
  component: lazyRouteComponent(
    () => import("./components/project-home"),
    "ProjectHomePage",
  ),
});

const projectSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$handle/settings",
  loader: projectLoader,
  component: lazyRouteComponent(
    () => import("./components/projects/project-settings"),
    "ProjectSettingsPage",
  ),
});

const projectActivityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$handle/activity",
  validateSearch: (search: Record<string, unknown>): { period: "today" | "week"; kind: "merged" | "failed" | "waiting" | "tasks" | "usage" } => ({
    period: search.period === "week" ? "week" : "today",
    kind: search.kind === "failed" || search.kind === "waiting" || search.kind === "tasks" || search.kind === "usage" ? search.kind : "merged",
  }),
  loader: projectLoader,
  component: lazyRouteComponent(
    () => import("./components/projects/project-activity"),
    "ProjectActivityPage",
  ),
});

const approvalsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/approvals",
  // `a` is the approval to open, set by the notification for it.
  validateSearch: (search: Record<string, unknown>): { a?: string } =>
    typeof search.a === "string" && search.a ? { a: search.a } : {},
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.channels,
          queryFn: () => api.channels(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.org,
          queryFn: () => api.org(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.runs,
          queryFn: () => api.runs(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.approvals,
          queryFn: () => api.approvals(),
        }),
      ]),
    ),
  component: lazyRouteComponent(
    () => import("./components/approvals/approvals-page"),
    "ApprovalsPage",
  ),
});

function tasksLoader({ context }: { context: RouterContext }) {
  return withAuthRedirect(() =>
    Promise.all([
      context.queryClient.ensureQueryData({
        queryKey: qk.me,
        queryFn: () => api.me(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.members,
        queryFn: () => api.members(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.channels,
        queryFn: () => api.channels(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.org,
        queryFn: () => api.org(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.tasks,
        queryFn: () => api.tasks(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.runs,
        queryFn: () => api.runs(),
      }),
      context.queryClient.ensureQueryData({
        queryKey: qk.approvals,
        queryFn: () => api.approvals(),
      }),
    ]),
  );
}

const tasksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tasks",
  loader: tasksLoader,
  component: lazyRouteComponent(
    () => import("./components/tasks/tasks-page"),
    "TasksPage",
  ),
});

const projectTasksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/p/$handle/tasks",
  loader: tasksLoader,
  component: lazyRouteComponent(
    () => import("./components/tasks/tasks-page"),
    "ProjectTasksPage",
  ),
});

const organizationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/organization",
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.org,
          queryFn: () => api.org(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.lanes,
          queryFn: () => api.lanes(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.runs,
          queryFn: () => api.runs(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.approvals,
          queryFn: () => api.approvals(),
        }),
      ]),
    ),
  component: lazyRouteComponent(() => import("./components/organization"), "OrganizationPage"),
});

const routinesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/routines",
  loader: ({ context }) =>
    withAuthRedirect(() =>
      Promise.all([
        context.queryClient.ensureQueryData({
          queryKey: qk.me,
          queryFn: () => api.me(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.members,
          queryFn: () => api.members(),
        }),
        context.queryClient.ensureQueryData({
          queryKey: qk.routines,
          queryFn: () => api.routines(),
        }),
      ]),
    ),
  component: lazyRouteComponent(() => import("./components/routines/routines"), "RoutinesPage"),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  pairRoute,
  devicesRoute,
  channelRoute,
  lanesRoute,
  officeRoute,
  office3dRoute,
  projectsRoute,
  projectRoute,
  projectSettingsRoute,
  projectActivityRoute,
  approvalsRoute,
  tasksRoute,
  projectTasksRoute,
  organizationRoute,
  routinesRoute,
]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  defaultPreloadDelay: 50,
  defaultPendingMs: 150,
  defaultPendingMinMs: 0,
  defaultPendingComponent: RoutePending,
  defaultErrorComponent: RouteError,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
