import { Injectable, computed, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { sectionForUrl } from '../navigation';

/** URL courante en signal + section de navigation active (barre du bas, menu, sous-onglets). */
@Injectable({ providedIn: 'root' })
export class CurrentUrlService {
  private readonly router = inject(Router);
  readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  readonly section = computed(() => sectionForUrl(this.url()));
  readonly path = computed(() => this.url().split(/[?#]/)[0]);
}
