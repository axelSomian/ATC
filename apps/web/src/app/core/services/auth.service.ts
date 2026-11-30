import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap, catchError, throwError } from 'rxjs';
import { AuthStore } from '../stores/auth.store';
import type { AuthUser, GoogleLoginResponse, LoginResponse, UserMe } from '../models/user.model';

const API = '/api/v1';

export interface SignupPayload {
  name: string;
  email: string;
  password: string;
  level: number;
  acceptTerms: true;
  phone?: string;
  city?: string;
  clubId?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  login(payload: LoginPayload) {
    return this.http.post<LoginResponse>(`${API}/auth/login`, payload, { withCredentials: true }).pipe(
      tap((res) => this.store.setAuth(res.user, res.accessToken)),
    );
  }

  signup(payload: SignupPayload) {
    return this.http.post<LoginResponse>(`${API}/auth/signup`, payload, { withCredentials: true }).pipe(
      tap((res) => this.store.setAuth(res.user, res.accessToken)),
    );
  }

  /** Échange l'ID token Google Identity Services contre une session TenCI. */
  loginWithGoogle(credential: string) {
    return this.http
      .post<GoogleLoginResponse>(`${API}/auth/google`, { credential }, { withCredentials: true })
      .pipe(tap((res) => this.store.setAuth(res.user, res.accessToken)));
  }

  refresh() {
    return this.http
      .post<{ accessToken: string }>(`${API}/auth/refresh`, {}, { withCredentials: true })
      .pipe(tap((res) => this.store.updateToken(res.accessToken)));
  }

  forgotPassword(email: string) {
    return this.http.post<{ message: string }>(`${API}/auth/forgot-password`, { email });
  }

  resetPassword(token: string, password: string) {
    return this.http
      .post<LoginResponse>(`${API}/auth/reset-password`, { token, password }, { withCredentials: true })
      .pipe(tap((res) => this.store.setAuth(res.user, res.accessToken)));
  }

  /** Confirme l'adresse via le lien reçu par e-mail (route publique). */
  verifyEmail(token: string) {
    return this.http.post<{ verified: boolean }>(`${API}/auth/verify-email`, { token });
  }

  /** Renvoie l'e-mail de confirmation (membre connecté). */
  resendVerification() {
    return this.http.post<{ sent?: boolean; alreadyVerified?: boolean }>(
      `${API}/auth/resend-verification`, {},
    );
  }

  /** Enregistre l'acceptation des CGU + politique de confidentialité. */
  acceptTerms() {
    return this.http.post<{ user: AuthUser }>(`${API}/auth/accept-terms`, {}).pipe(
      tap((res) => this.store.setUser(res.user)),
    );
  }

  logout() {
    return this.http.post(`${API}/auth/logout`, {}, { withCredentials: true }).pipe(
      tap(() => {
        this.store.clear();
        this.router.navigate(['/auth/login']);
      }),
    );
  }

  getMe() {
    return this.http.get<UserMe>(`${API}/auth/me`).pipe(
      tap((user) => this.store.setUser(user as any)),
    );
  }

  /** Try to restore session from stored token on app init */
  tryRestoreSession() {
    if (!this.store.accessToken()) return;
    this.getMe().pipe(catchError(() => throwError(() => null))).subscribe({
      error: () => this.store.clear(),
    });
  }
}
