import type {
  Activity,
  AdjustmentRequest,
  AssignmentStatus,
  CalendarItem,
  Deliverable,
  ImportIssue,
  Member,
  Notice,
  Role,
  Task,
  TaskInput,
  TaskSummary,
  User,
  Workload
} from "../types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string[]>,
    public details?: ImportIssue[]
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
}

function notifyUnauthorized() {
  window.dispatchEvent(new Event("auth:unauthorized"));
}

async function responseError(response: Response): Promise<ApiError> {
  let payload: { error?: { code?: string; message?: string; fields?: Record<string, string[]>; details?: ImportIssue[] } } = {};
  try {
    payload = await response.json();
  } catch {
    // The fallback below also covers non-JSON proxy errors.
  }
  const fallback = response.status === 403
    ? "没有权限执行此操作"
    : response.status === 409
      ? "数据已变化，请刷新后重试"
      : `请求失败（${response.status}）`;
  return new ApiError(
    response.status,
    payload.error?.code || "REQUEST_FAILED",
    payload.error?.message || fallback,
    payload.error?.fields,
    payload.error?.details
  );
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? (isForm ? options.body as FormData : JSON.stringify(options.body)) : undefined
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "无法连接服务，请检查网络后重试");
  }
  if (!response.ok) {
    if (response.status === 401) notifyUnauthorized();
    throw await responseError(response);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => value && search.set(key, value));
  const value = search.toString();
  return value ? `?${value}` : "";
}

export const authApi = {
  login: (username: string, password: string) => request<{ user: User }>("/api/auth/login", { method: "POST", body: { username, password } }),
  me: () => request<{ user: User }>("/api/auth/me"),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>("/api/auth/change-password", { method: "POST", body: { currentPassword, newPassword } })
};

export const memberApi = {
  list: (includeLeaders = false) => request<{ members: Member[] }>(`/api/members${includeLeaders ? "?includeLeaders=1" : ""}`),
  create: (input: { name: string; username: string; password: string; role?: Role }) =>
    request<{ member: Member }>("/api/members", { method: "POST", body: input }),
  import: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<{ createdCount: number }>("/api/members/import", { method: "POST", body });
  },
  setStatus: (id: number, isActive: boolean) =>
    request<{ message: string }>(`/api/members/${id}/status`, { method: "PATCH", body: { isActive } }),
  resetPassword: (id: number, password: string) =>
    request<{ message: string }>(`/api/members/${id}/reset-password`, { method: "POST", body: { password } })
};

export const taskApi = {
  list: (range: { from?: string; to?: string } = {}) =>
    request<{ tasks: Task[]; summary: TaskSummary | null }>(`/api/tasks${query(range)}`),
  get: (id: number) => request<{ task: Task }>(`/api/tasks/${id}`),
  create: (input: TaskInput) => request<{ task: Task }>("/api/tasks", { method: "POST", body: input }),
  update: (id: number, input: TaskInput) => request<{ task: Task }>(`/api/tasks/${id}`, { method: "PUT", body: input }),
  copy: (id: number, dates: { startAt: string; endAt: string; claimDeadline: string }) =>
    request<{ task: Task }>(`/api/tasks/${id}/copy`, { method: "POST", body: dates }),
  archive: (id: number) => request<{ task: Task }>(`/api/tasks/${id}/archive`, { method: "POST" }),
  restore: (id: number) => request<{ task: Task }>(`/api/tasks/${id}/restore`, { method: "POST" }),
  /** 彻底删除：任务、人员安排、成果与附件文件全部清除，不可恢复 */
  remove: (id: number) => request<void>(`/api/tasks/${id}`, { method: "DELETE" })
};

export const assignmentApi = {
  accept: (id: number, version: number) => request<{ message: string }>(`/api/assignments/${id}/accept`, { method: "POST", body: { version } }),
  progress: (id: number, version: number, status: Extract<AssignmentStatus, "in_progress" | "completed">) =>
    request<{ message: string }>(`/api/assignments/${id}/progress`, { method: "PATCH", body: { version, status } }),
  requestAdjustment: (id: number, version: number, reason: string) =>
    request<{ message: string }>(`/api/assignments/${id}/adjustment-requests`, { method: "POST", body: { version, reason } }),
  getDeliverable: (id: number) => request<{ deliverable: Deliverable }>(`/api/assignments/${id}/deliverable`),
  saveDeliverable: (id: number, content: string) =>
    request<{ deliverable: Deliverable }>(`/api/assignments/${id}/deliverable`, { method: "PUT", body: { content } }),
  uploadAttachments: (id: number, files: File[]) => {
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    return request<{ deliverable: Deliverable }>(`/api/assignments/${id}/deliverable/attachments`, { method: "POST", body });
  },
  deleteAttachment: (assignmentId: number, attachmentId: number) =>
    request<void>(`/api/assignments/${assignmentId}/deliverable/attachments/${attachmentId}`, { method: "DELETE" })
};

export const adjustmentApi = {
  list: (status: "pending" | "all" = "pending") =>
    request<{ requests: AdjustmentRequest[] }>(`/api/adjustment-requests?status=${status}`),
  reject: (id: number, resolutionNote: string) =>
    request<{ message: string }>(`/api/adjustment-requests/${id}/reject`, { method: "POST", body: { resolutionNote } }),
  reschedule: (id: number, input: { startAt: string; endAt: string; claimDeadline: string; resolutionNote: string }) =>
    request<{ message: string }>(`/api/adjustment-requests/${id}/reschedule`, { method: "POST", body: input }),
  replace: (id: number, newMemberId: number, resolutionNote: string) =>
    request<{ message: string }>(`/api/adjustment-requests/${id}/replace`, { method: "POST", body: { newMemberId, resolutionNote } })
};

export const noticeApi = {
  list: () => request<{ notices: Notice[] }>("/api/notices"),
  get: (id: number) => request<{ notice: Notice }>(`/api/notices/${id}`),
  create: (title: string, body: string) => request<{ id: number }>("/api/notices", { method: "POST", body: { title, body } }),
  update: (id: number, title: string, body: string) => request<{ message: string }>(`/api/notices/${id}`, { method: "PUT", body: { title, body } }),
  delete: (id: number) => request<void>(`/api/notices/${id}`, { method: "DELETE" })
};

export const activityApi = {
  list: () => request<{ activities: Activity[] }>("/api/activities"),
  create: (input: Omit<Activity, "id">) => request<{ id: number }>("/api/activities", { method: "POST", body: input }),
  update: (id: number, input: Omit<Activity, "id">) => request<{ message: string }>(`/api/activities/${id}`, { method: "PUT", body: input }),
  delete: (id: number) => request<void>(`/api/activities/${id}`, { method: "DELETE" })
};

export const calendarApi = {
  get: (month: string) => request<{ tasks: CalendarItem[]; activities: CalendarItem[]; range: { from: string; to: string } }>(`/api/calendar?month=${month}`)
};

export const statisticsApi = {
  workload: (period: "week" | "month", date: string) =>
    request<{ workload: Workload[]; range: { from: string; to: string } }>(`/api/statistics/workload${query({ period, date })}`)
};

export async function downloadAttachment(id: number, filename: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api/attachments/${id}/download`, { credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "无法连接服务，请检查网络后重试");
  }
  if (!response.ok) {
    if (response.status === 401) notifyUnauthorized();
    throw await responseError(response);
  }
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
