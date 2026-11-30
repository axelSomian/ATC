import { Component, inject } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthStore } from '../../core/stores/auth.store';
import { AuthService } from '../../core/services/auth.service';
import { MessagesService } from '../../core/services/messages.service';
import { NAV_EXTRAS, NAV_SECTIONS, navIcon, type NavSectionId } from '../../core/navigation';
import { CurrentUrlService } from '../../core/services/current-url.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <aside class="sidebar">
      <div class="sidebar-logo">
        <span class="logo-text">TenCI</span>
      </div>

      <nav class="sidebar-nav">
        @if (store.isAdmin()) {
          <a routerLink="/admin" routerLinkActive="active" class="nav-item">
            <span class="nav-icon" [innerHTML]="adminIcon"></span>
            <span>Administration</span>
          </a>
        } @else {
          @for (sec of sections; track sec.id) {
            <a [routerLink]="sec.route" class="nav-item" [class.active]="current.section() === sec.id && !sec.children"
              [class.in-section]="current.section() === sec.id && !!sec.children">
              <span class="nav-icon" [innerHTML]="icons[sec.id]"></span>
              <span>{{ sec.label }}</span>
            </a>
            @if (sec.children) {
              <div class="nav-sub">
                @for (c of sec.children; track c.route) {
                  <a [routerLink]="c.route" routerLinkActive="active" class="nav-subitem">{{ c.label }}</a>
                }
              </div>
            }
          }
          <div class="nav-sep" role="separator"></div>
          @for (x of extras; track x.route) {
            <a [routerLink]="x.route" routerLinkActive="active" class="nav-item">
              <span class="nav-icon" [innerHTML]="x.svg"></span>
              <span>{{ x.label }}</span>
            </a>
          }
          <a routerLink="/messages" routerLinkActive="active" class="nav-item">
            <span class="nav-icon" [innerHTML]="messagesIcon"></span>
            <span>Messages</span>
            @if (messages.unreadTotal() > 0) {
              <span class="nav-count">{{ messages.unreadTotal() > 9 ? '9+' : messages.unreadTotal() }}</span>
            }
          </a>
        }
      </nav>

      <div class="sidebar-footer">
        @if (user()) {
          <div class="user-chip">
            <div class="avatar avatar-sm">{{ user()!.initials }}</div>
            <div class="user-info">
              <span class="user-name">{{ user()!.name }}</span>
              <span class="user-level text-muted">Niveau {{ user()!.level }}</span>
            </div>
          </div>
        }
        <button class="btn-logout" (click)="logout()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Déconnexion
        </button>
        <p class="sidebar-legal">
          <a routerLink="/legal/cgu">CGU</a>
          <span>·</span>
          <a routerLink="/legal/confidentialite">Confidentialité</a>
        </p>
      </div>
    </aside>
  `,
  styleUrl: './sidebar.component.css',
})
export class SidebarComponent {
  // Icônes = constantes SVG codées en dur (jamais de donnée utilisateur) : on les marque sûres,
  // sinon le sanitizer d'Angular retire le <svg> et l'icône disparaît.
  private readonly sanitizer = inject(DomSanitizer);
  private readonly authService = inject(AuthService);
  protected readonly store = inject(AuthStore);
  readonly messages = inject(MessagesService);
  readonly user = this.store.user;

  readonly adminIcon: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>');

  readonly messagesIcon: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>');

  protected readonly current = inject(CurrentUrlService);
  protected readonly sections = NAV_SECTIONS;
  protected readonly icons = Object.fromEntries(
    NAV_SECTIONS.map((sec) => [sec.id, this.sanitizer.bypassSecurityTrustHtml(navIcon(sec.icon as Parameters<typeof navIcon>[0], 18))]),
  ) as Record<NavSectionId, SafeHtml>;
  protected readonly extras = NAV_EXTRAS.map((x) => ({ ...x, svg: this.sanitizer.bypassSecurityTrustHtml(navIcon(x.icon, 18)) }));

  logout(): void {
    this.authService.logout().subscribe();
  }
}
