import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController, type TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirebaseAuthService } from '../../../core/services/firebase-auth.service';
import { TaskApiRepository } from './task-api.repository';

describe('TaskApiRepository', () => {
  let repository: TaskApiRepository;
  let http: HttpTestingController;
  const user = {
    uid: 'user-1',
    getIdToken: vi.fn().mockResolvedValue('firebase-id-token'),
  };

  beforeEach(() => {
    user.getIdToken.mockClear();
    user.getIdToken.mockResolvedValue('firebase-id-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        TaskApiRepository,
        {
          provide: FirebaseAuthService,
          useValue: { user: signal(user) },
        },
      ],
    });
    repository = TestBed.inject(TaskApiRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('loads the signed-in user tasks using a Firebase bearer token', async () => {
    const onTasks = vi.fn();
    const onError = vi.fn();
    const stop = repository.watch('user-1', onTasks, onError);
    let request!: TestRequest;
    await vi.waitFor(() => {
      request = http.expectOne('http://127.0.0.1:8000/api/tasks');
    });

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer firebase-id-token');
    request.flush([{
      id: 'task-1',
      subject: 'Mathematics',
      description: 'Review algebra',
      dueAt: 1_900_000_000_000,
      completedAt: null,
    }]);

    await vi.waitFor(() => expect(onTasks).toHaveBeenCalledOnce());
    expect(onTasks).toHaveBeenCalledWith([{
      id: 'task-1',
      subject: 'Mathematics',
      description: 'Review algebra',
      dueAt: 1_900_000_000_000,
      completedAt: null,
    }]);
    expect(onError).not.toHaveBeenCalled();
    stop();
  });

  it('rejects task operations when the requested owner is not signed in', async () => {
    await expect(repository.delete('another-user', 'task-1'))
      .rejects.toThrow('Sign in before managing tasks.');
    http.expectNone('http://127.0.0.1:8000/api/tasks/task-1');
  });
});
