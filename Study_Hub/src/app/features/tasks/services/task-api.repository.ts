import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Subject, catchError, firstValueFrom, from, map, merge, switchMap, timer } from 'rxjs';
import { FirebaseAuthService } from '../../../core/services/firebase-auth.service';
import { API_BASE_URL } from '../../../core/services/api.config';
import type { StudyTask } from '../models/study-task.model';

type NewStudyTask = Omit<StudyTask, 'id'>;
type TaskChanges = Partial<NewStudyTask>;
type HttpMethod = 'POST' | 'PATCH' | 'DELETE';

@Injectable({ providedIn: 'root' })
export class TaskApiRepository {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(FirebaseAuthService);
  private readonly refreshRequests = new Subject<void>();

  watch(
    userId: string,
    onTasks: (tasks: StudyTask[]) => void,
    onError: (error: Error) => void,
  ): () => void {
    const subscription = merge(timer(0, 15_000), this.refreshRequests).pipe(
      switchMap(() => from(this.loadTasks(userId)).pipe(
        map(parseTasks),
        catchError((error: unknown) => {
          onError(toError(error));
          return EMPTY;
        }),
      )),
    ).subscribe(onTasks);

    return () => subscription.unsubscribe();
  }

  async create(userId: string, task: NewStudyTask): Promise<string> {
    const response = await this.request<unknown>(userId, 'POST', '/api/tasks', task);
    if (!isRecord(response) || typeof response['id'] !== 'string') {
      throw new Error('The StudyHub API returned an invalid created task.');
    }

    this.refreshRequests.next();
    return response['id'];
  }

  async update(userId: string, taskId: string, changes: TaskChanges): Promise<void> {
    await this.request<unknown>(userId, 'PATCH', `/api/tasks/${encodeURIComponent(taskId)}`, changes);
    this.refreshRequests.next();
  }

  async delete(userId: string, taskId: string): Promise<void> {
    await this.request<void>(userId, 'DELETE', `/api/tasks/${encodeURIComponent(taskId)}`);
    this.refreshRequests.next();
  }

  private async loadTasks(userId: string): Promise<unknown> {
    const user = this.requireCurrentUser(userId);
    const token = await user.getIdToken();
    return firstValueFrom(this.http.get<unknown>(`${API_BASE_URL}/api/tasks`, {
      headers: new HttpHeaders({ Authorization: `Bearer ${token}` }),
    }));
  }

  private async request<T>(
    userId: string,
    method: HttpMethod,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const user = this.requireCurrentUser(userId);
    const token = await user.getIdToken();
    return firstValueFrom(this.http.request<T>(method, `${API_BASE_URL}${path}`, {
      body,
      headers: new HttpHeaders({ Authorization: `Bearer ${token}` }),
    }));
  }

  private requireCurrentUser(userId: string) {
    const user = this.auth.user();
    if (!user || user.uid !== userId) {
      throw new Error('Sign in before managing tasks.');
    }
    return user;
  }
}

function parseTasks(value: unknown): StudyTask[] {
  if (!Array.isArray(value)) {
    throw new Error('The StudyHub API returned an invalid task list.');
  }

  return value.map((task, index) => {
    if (
      !isRecord(task)
      || typeof task['id'] !== 'string'
      || typeof task['subject'] !== 'string'
      || typeof task['description'] !== 'string'
      || typeof task['dueAt'] !== 'number'
      || !Number.isFinite(task['dueAt'])
      || (
        task['completedAt'] !== null
        && (typeof task['completedAt'] !== 'number' || !Number.isFinite(task['completedAt']))
      )
    ) {
      throw new Error(`The StudyHub API returned invalid task data at index ${index}.`);
    }

    return {
      id: task['id'],
      subject: task['subject'],
      description: task['description'],
      dueAt: task['dueAt'],
      completedAt: task['completedAt'],
    };
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error('The StudyHub API request failed.');
}
