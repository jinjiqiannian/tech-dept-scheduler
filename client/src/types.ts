export type Role = "leader" | "member";

export interface User {
  id: number;
  name: string;
  username: string;
  role: Role;
}

export type AssignmentStatus = "pending" | "accepted" | "in_progress" | "completed" | "adjustment_requested";

export interface Assignment {
  id: number;
  taskId: number;
  memberId: number;
  memberName: string;
  status: AssignmentStatus;
  version: number;
  acceptedAt: string | null;
  completedAt: string | null;
  claimOverdue: boolean;
  completionOverdue: boolean;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  location: string;
  claimDeadline: string;
  requiredCount: number;
  /** 归档时间；null 表示任务还在看板上 */
  archivedAt: string | null;
  createdBy: number;
  creatorName: string;
  createdAt: string;
  updatedAt: string;
  assignments: Assignment[];
  myAssignment: Assignment | null;
  isCompleted: boolean;
}

export interface TaskSummary {
  taskCount: number;
  requiredPeople: number;
  pendingCount: number;
  adjustmentCount: number;
}

export interface TaskInput {
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  location: string;
  claimDeadline: string;
  requiredCount: number;
  memberIds: number[];
}

export interface Member {
  id: number;
  name: string;
  username: string;
  role: Role;
  is_active: number;
  created_at?: string;
}

export interface ImportIssue {
  row: number;
  message: string;
}

export interface AdjustmentRequest {
  id: number;
  assignmentId: number;
  reason: string;
  decision: "pending" | "rejected" | "rescheduled" | "replaced";
  resolutionNote: string | null;
  handledAt?: string | null;
  createdAt: string;
  taskId?: number;
  taskTitle?: string;
  startAt?: string;
  endAt?: string;
  claimDeadline?: string;
  location?: string;
  memberName: string;
}

export interface Attachment {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface Deliverable {
  id?: number;
  assignmentId: number;
  content: string;
  createdAt?: string;
  updatedAt?: string;
  attachments: Attachment[];
}

export interface Notice {
  id: number;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  creatorName: string;
}

export interface Activity {
  id: number;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  location: string;
}

export interface CalendarItem {
  id: number;
  title: string;
  description?: string;
  startAt: string;
  endAt: string;
  location: string;
}

export interface Workload {
  memberId: number;
  memberName: string;
  isActive: number;
  pending: number;
  accepted: number;
  inProgress: number;
  completed: number;
  adjustmentRequested: number;
  claimOverdue: number;
  completionOverdue: number;
}
