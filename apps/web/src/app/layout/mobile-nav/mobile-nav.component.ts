import { Component, inject } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NAV_SECTIONS, navIcon, type NavSectionId } from '../../core/navigation';
import { CurrentUrlService } from '../../core/services/current-url.service';
import { AuthStore } from '../../core/stores/auth.store';

@Component({
  selector: 'app-mobile-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="mobile-nav">
      @if (store.isAdmin()) {
        <a routerLink="/admin" routerLinkActive="active" class="nav-tab">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <span>Administration</span>
        </a>
      } @else {
        @for (sec of sections; track sec.id) {
          <a [routerLink]="sec.route" class="nav-tab" [class.active]="current.section() === sec.id"
            [attr.aria-current]="current.section() === sec.id ? 'page' : null">
            <span class="nav-icon" [innerHTML]="icons[sec.id]"></span>
            <span>{{ sec.label }}</span>
          </a>
        }
      }
    </nav>
  `,
  styleUrl: './mobile-nav.component.css',
})
export class MobileNavComponent {
  protected readonly store = inject(AuthStore);
  protected readonly current = inject(CurrentUrlService);
  protected readonly sections = NAV_SECTIONS;
  // Icônes = constantes SVG codées en dur (jamais de donnée utilisateur) : on les marque sûres,
  // sinon le sanitizer d'Angular retire le <svg> et l'icône disparaît.
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly icons = Object.fromEntries(
    NAV_SECTIONS.map((s) => [s.id, this.sanitizer.bypassSecurityTrustHtml(navIcon(s.icon as Parameters<typeof navIcon>[0]))]),
  ) as Record<NavSectionId, SafeHtml>;
}
