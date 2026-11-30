import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NAV_SECTIONS, type NavLink, type NavSectionId } from '../../core/navigation';
import { CurrentUrlService } from '../../core/services/current-url.service';

/**
 * Sous-onglets d'une section de navigation (ex. Compétition : Tournois | Classement),
 * affichés en haut des pages concernées.
 */
@Component({
  selector: 'app-section-tabs',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (links().length > 1) {
      <nav class="st" [attr.aria-label]="label()">
        @for (l of links(); track l.label) {
          <a [routerLink]="l.route" [queryParams]="l.query ?? null" class="st-tab" [class.active]="isActive(l)"
            [attr.aria-current]="isActive(l) ? 'page' : null">
            @if (l.short) { <span class="st-long">{{ l.label }}</span><span class="st-short">{{ l.short }}</span> }
            @else { {{ l.label }} }
          </a>
        }
      </nav>
    }
  `,
  styles: [`
    :host { display: block; }
    .st {
      display: inline-flex; gap: 4px; padding: 4px; margin-bottom: var(--space-4);
      background: var(--color-cream); border-radius: var(--radius-full); max-width: 100%; overflow-x: auto;
    }
    .st-tab {
      padding: 8px 18px; border-radius: var(--radius-full); white-space: nowrap; text-decoration: none;
      font-size: var(--text-sm); font-weight: 600; color: var(--color-muted);
    }
    .st-tab:hover { color: var(--color-ink); }
    .st-tab.active { background: var(--color-deep-forest); color: var(--color-surface); }
    .st-short { display: none; }
    .st-tab:focus-visible { outline: 2px solid var(--color-deep-forest); outline-offset: 2px; }
    @media (max-width: 768px) {
      .st { display: flex; }
      .st-tab { flex: 1; text-align: center; padding: 8px 10px; }
      .st-long { display: none; }
      .st-short { display: inline; }
    }
  `],
})
export class SectionTabsComponent {
  readonly section = input.required<NavSectionId>();
  private readonly current = inject(CurrentUrlService);
  private readonly def = computed(() => NAV_SECTIONS.find((s) => s.id === this.section()));
  readonly links = computed(() => this.def()?.children ?? []);
  readonly label = computed(() => this.def()?.label ?? '');
  isActive(l: NavLink): boolean {
    const p = this.current.path();
    if (!(p === l.route || p.startsWith(l.route + '/'))) return false;
    if (!l.query) return true;
    const params = new URLSearchParams(this.current.url().split('?')[1] ?? '');
    const entries = Object.entries(l.query);
    if (entries.every(([k]) => !params.has(k))) return !!l.isDefault;
    return entries.every(([k, v]) => params.get(k) === v);
  }
}
