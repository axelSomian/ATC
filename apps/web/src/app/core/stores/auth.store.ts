import { Injectable, signal, computed } from '@angular/core';
import type { AuthUser } from '../models/user.model';
import { STORAGE_KEYS } from '../storage-keys';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly _user = signal<AuthUser | null>(null);
  private readonly _accessToken = signal<string | null>(this.loadToken());
  private readonly _loading = signal(false);

  readonly user = this._user.asReadonly();
  readonly accessToken = this._accessToken.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly isAuthenticated = computed(() => this._accessToken() !== null);
  readonly isAdmin = computed(() => this._user()?.role === 'admin');

  setAuth(user: AuthUser, accessToken: string): void {
    this._user.set(user);
    this._accessToken.set(accessToken);
    localStorage.setItem(STORAGE_KEYS.token, accessToken);
  }

  setUser(user: AuthUser): void {
    this._user.set(user);
  }

  updateToken(accessToken: string): void {
    this._accessToken.set(accessToken);
    localStorage.setItem(STORAGE_KEYS.token, accessToken);
  }

  clear(): void {
    this._user.set(null);
    this._accessToken.set(null);
    localStorage.removeItem(STORAGE_KEYS.token);
  }

  setLoading(v: boolean): void {
    this._loading.set(v);
  }

  private loadToken(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.token);
    } catch {
      return null;
    }
  }
}
