export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskSortOption =
  | 'createdAt_desc'
  | 'createdAt_asc'
  | 'dueDate_asc'
  | 'dueDate_desc';

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  completedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummaryDto {
  total: number;
  byStatus: {
    pending: number;
    in_progress: number;
    completed: number;
  };
  overdueCount: number;
  overduePreview: TaskDto[];
}

export interface TaskListPageDto {
  items: TaskDto[];
  page: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
    sort: TaskSortOption;
  };
  summary?: DashboardSummaryDto;
}

export interface TaskListQueryParams {
  status?: TaskStatus;
  priority?: TaskPriority;
  category?: string;
  overdue?: boolean;
  search?: string;
  sort?: TaskSortOption;
  limit?: number;
  cursor?: string;
  includeSummary?: boolean;
}

export interface CreateTaskPayload {
  title: string;
  description?: string | null;
  category?: string | null;
  priority: TaskPriority;
  dueDate: string;
}

export interface UpdateTaskPayload {
  version: number;
  title?: string;
  description?: string | null;
  category?: string | null;
  priority?: TaskPriority;
  status?: 'pending' | 'in_progress';
  dueDate?: string | null;
}
