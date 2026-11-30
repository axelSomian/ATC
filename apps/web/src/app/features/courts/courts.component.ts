import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CourtsService,
  type Availability,
  type CourtBooking,
  type CourtSite,
  type MyBookings,
  type SitesResponse,
} from '../../core/services/courts.service';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';

type View = 'reserver' | 'mes-reservations';
type PaymentMethod = 'wave' | 'cinetpay';

interface Selected {
  courtId: string;
  courtName: string;
  startsAt: string;
}

// Heures en UTC = heure d'Abidjan : formatage forcé en UTC, en français.
const fmtDayShort = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' });
const fmtDayNum = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: 'UTC' });
const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' });
const fmtLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const fmtHour = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/**
 * Location des terrains fédéraux : grille terrains × heures, sélection de
 * créneaux d'1 h, paiement simulé (comme la licence) ou crédits, et « Mes
 * réservations » (annulation ≥ N h avant → crédit d'1 heure, sans expiration).
 */
@Component({
  selector: 'app-courts',
  standalone: true,
  imports: [EmptyStateComponent],
  templateUrl: './courts.component.html',
  styleUrl: './courts.component.css',
})
export class CourtsComponent implements OnInit {
  private readonly svc = inject(CourtsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly view = signal<View>('reserver');
  readonly loading = signal(true);
  readonly data = signal<SitesResponse | null>(null);
  readonly siteId = signal<string | null>(null);
  readonly day = signal<string | null>(null);
  readonly availability = signal<Availability | null>(null);
  readonly gridLoading = signal(false);
  readonly selected = signal<Selected[]>([]);
  readonly error = signal<string | null>(null);

  readonly checkout = signal(false);
  readonly method = signal<PaymentMethod>('wave');
  readonly paying = signal(false);
  readonly confirmation = signal<CourtBooking[] | null>(null);

  readonly bookings = signal<MyBookings | null>(null);
  readonly cancelling = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly site = computed<CourtSite | null>(() => this.data()?.sites.find((s) => s.id === this.siteId()) ?? null);
  readonly credits = computed(() => this.bookings()?.credits ?? this.data()?.credits ?? 0);
  readonly total = computed(() => this.selected().length * (this.site()?.hourlyRate ?? 0));
  readonly canUseCredits = computed(() => this.selected().length > 0 && this.credits() >= this.selected().length);

  /** Jours réservables (aujourd'hui → dernier jour autorisé), avec l'état ouvert/fermé du site. */
  readonly days = computed(() => {
    const d = this.data();
    const s = this.site();
    if (!d || !s) return [];
    const out: { key: string; dow: string; num: string; month: string; open: boolean }[] = [];
    const start = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    const last = new Date(d.lastBookableDay + 'T00:00:00Z');
    for (let t = start.getTime(); t <= last.getTime(); t += 86_400_000) {
      const date = new Date(t);
      out.push({
        key: date.toISOString().slice(0, 10),
        dow: fmtDayShort.format(date).replace('.', ''),
        num: fmtDayNum.format(date),
        month: fmtMonth.format(date).replace('.', ''),
        open: Boolean(s.hours[String(date.getUTCDay())]),
      });
    }
    return out;
  });

  ngOnInit(): void {
    const vue = this.route.snapshot.queryParamMap.get('vue');
    if (vue === 'mes-reservations') this.view.set('mes-reservations');
    this.svc.sites().subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
        if (d.sites.length) this.pickSite(d.sites[0].id);
      },
      error: () => { this.loading.set(false); this.error.set('Impossible de charger les terrains.'); },
    });
    this.loadBookings();
  }

  setView(v: View): void {
    this.view.set(v);
    this.router.navigate([], { queryParams: { vue: v === 'reserver' ? null : v }, replaceUrl: true });
    if (v === 'mes-reservations') this.loadBookings();
  }

  pickSite(id: string): void {
    this.siteId.set(id);
    this.selected.set([]);
    const firstOpen = this.days().find((d) => d.open);
    this.pickDay(firstOpen?.key ?? this.days()[0]?.key ?? null);
  }

  pickDay(key: string | null): void {
    this.day.set(key);
    this.loadGrid();
  }

  private loadGrid(): void {
    const s = this.site();
    const day = this.day();
    if (!s || !day) { this.availability.set(null); return; }
    this.gridLoading.set(true);
    this.svc.availability(s.slug, day).subscribe({
      next: (a) => { this.availability.set(a); this.gridLoading.set(false); },
      error: (err: HttpErrorResponse) => { this.gridLoading.set(false); this.error.set(err.error?.error ?? 'Erreur de chargement.'); },
    });
  }

  isSelected(courtId: string, startsAt: string): boolean {
    return this.selected().some((s) => s.courtId === courtId && s.startsAt === startsAt);
  }

  toggle(courtId: string, courtName: string, startsAt: string, state: string): void {
    if (state !== 'free') return;
    this.error.set(null);
    if (this.isSelected(courtId, startsAt)) {
      this.selected.update((l) => l.filter((s) => !(s.courtId === courtId && s.startsAt === startsAt)));
    } else {
      this.selected.update((l) => [...l, { courtId, courtName, startsAt }].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
    }
  }

  openCheckout(): void {
    if (!this.selected().length) return;
    this.error.set(null);
    this.checkout.set(true);
  }

  confirm(payWith: 'payment' | 'credit'): void {
    if (this.paying()) return;
    this.paying.set(true);
    this.error.set(null);
    const slots = this.selected().map((s) => ({ courtId: s.courtId, startsAt: s.startsAt }));
    const run = () =>
      this.svc.book(slots, payWith).subscribe({
        next: (mine) => {
          this.bookings.set(mine);
          const keys = new Set(slots.map((s) => `${s.courtId}|${new Date(s.startsAt).getTime()}`));
          this.confirmation.set(mine.upcoming.filter((b) => keys.has(`${b.court.id}|${new Date(b.startsAt).getTime()}`)));
          this.paying.set(false);
          this.checkout.set(false);
          this.selected.set([]);
          this.loadGrid();
          this.refreshSites();
        },
        error: (err: HttpErrorResponse) => {
          this.paying.set(false);
          this.error.set(err.error?.error ?? 'La réservation a échoué. Réessaie.');
          this.loadGrid();
        },
      });
    // Paiement simulé comme la licence : court délai pour rester crédible.
    if (payWith === 'payment') setTimeout(run, 900);
    else run();
  }

  closeConfirmation(): void {
    this.confirmation.set(null);
  }

  cancel(b: CourtBooking): void {
    const msg = b.cancelGivesCredit
      ? `Annuler ce créneau ? Tu recevras 1 crédit d'1 heure pour réserver un autre créneau (pas de remboursement).`
      : `Annuler ce créneau ? Il commence dans moins de ${this.bookings()?.settings.creditCancelHours ?? 2} h : tu ne recevras pas de crédit.`;
    if (!confirm(msg)) return;
    this.cancelling.set(b.id);
    this.svc.cancel(b.id).subscribe({
      next: (r) => {
        this.bookings.set(r);
        this.cancelling.set(null);
        this.notice.set(r.creditGranted ? 'Créneau annulé — 1 crédit ajouté à ton compte.' : 'Créneau annulé, sans crédit.');
        this.loadGrid();
        this.refreshSites();
      },
      error: (err: HttpErrorResponse) => {
        this.cancelling.set(null);
        this.notice.set(err.error?.error ?? 'Annulation impossible.');
      },
    });
  }

  private loadBookings(): void {
    this.svc.myBookings().subscribe({ next: (b) => this.bookings.set(b) });
  }

  private refreshSites(): void {
    this.svc.sites().subscribe({ next: (d) => this.data.set(d) });
  }

  /* ── Formatage ── */
  hour(iso: string): string {
    return fmtHour.format(new Date(iso));
  }
  longDay(iso: string): string {
    const s = fmtLong.format(new Date(iso));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  price(n: number): string {
    return `${n.toLocaleString('fr-FR').replace(/ /g, ' ')} F`;
  }
  stateLabel(b: CourtBooking): string {
    switch (b.state) {
      case 'upcoming': return 'À venir';
      case 'in_progress': return 'En cours';
      case 'played': return 'Jouée';
      case 'absent': return 'Absence';
      case 'cancelled':
        return b.cancelledBy === 'admin' ? 'Annulée par la fédération' : b.creditGiven ? 'Annulée · crédit reçu' : 'Annulée';
    }
  }
  slotTitle(state: string): string {
    return state === 'taken' ? 'Déjà réservé' : state === 'mine' ? 'Ta réservation' : state === 'unavailable' ? 'Indisponible' : 'Libre';
  }
}
