import { SectionTabsComponent } from '../../shared/section-tabs/section-tabs.component';
import { Component, OnInit, inject, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { MembersService, type UpdateProfilePayload } from '../../core/services/members.service';
import { MatchesService, type MyStats } from '../../core/services/matches.service';
import { ReferenceService } from '../../core/services/reference.service';
import { BadgesPanelComponent } from '../../shared/badges-panel/badges-panel.component';
import { StatTileComponent } from '../../shared/ui/stat-tile.component';
import { SectionTitleComponent } from '../../shared/ui/section-title.component';
import { CITIES_CI } from '@atc/shared';
import type { UserMe } from '../../core/models/user.model';
import type { UpcomingMatch } from '../../core/models/match.model';
import type { LevelRef } from '../../core/models/reference.model';

const TIMES = [
  { value: 'matin', label: 'Matin (7h–12h)' },
  { value: 'midi', label: 'Midi (12h–14h)' },
  { value: 'apm', label: 'Après-midi (14h–18h)' },
  { value: 'soir', label: 'Soir (18h–21h)' },
  { value: 'weekend', label: 'Weekend' },
];

// Repli si le catalogue des clubs (DB) est injoignable au démarrage.
const VENUE_FALLBACK = [
  'Le Central Tennis Club (LCTC)', "N'Goran Tennis Concept (NTC)", 'Golf Tennis Club',
  'Sotra Tennis Academy', 'Athlétic Club', 'Sol Béni', 'Yop Tennis Academy',
];

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [SectionTabsComponent, ReactiveFormsModule, DatePipe, RouterLink, BadgesPanelComponent, StatTileComponent, SectionTitleComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css',
})
export class ProfileComponent implements OnInit {
  private readonly membersService = inject(MembersService);
  private readonly matchesService = inject(MatchesService);
  private readonly reference = inject(ReferenceService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  /** Arrivée depuis une 1re connexion Google → inviter à compléter le profil. */
  readonly showWelcome = signal(this.route.snapshot.queryParamMap.get('bienvenue') === '1');

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  readonly profile         = signal<UserMe | null>(null);
  readonly stats           = signal<MyStats | null>(null);
  readonly nextMatch       = signal<UpcomingMatch | null>(null);
  readonly loading         = signal(true);
  readonly saving          = signal(false);
  readonly editing         = signal(false);
  readonly error           = signal('');
  readonly avatarPreview   = signal<string | null>(null);
  readonly uploadingAvatar = signal(false);

  readonly selectedCourts = signal<string[]>([]);
  readonly selectedTimes  = signal<string[]>([]);
  readonly selectedLevel  = signal(1);

  readonly dots = [1, 2, 3, 4, 5];
  readonly cities = CITIES_CI;
  readonly times  = TIMES;
  readonly courts = computed(() => {
    const names = this.reference.venueNames();
    return names.length ? names : VENUE_FALLBACK;
  });
  readonly clubsByZone = this.reference.clubsByZone;
  readonly otherClub   = this.reference.otherClub;

  /** Choix libre du niveau tant que le joueur n'est entré dans aucun tournoi (verrou côté API aussi). */
  readonly levelEditable  = computed(() => this.profile()?.levelEditable !== false);
  readonly levelLabel     = computed(() => this.reference.levelLabel(this.profile()?.level ?? 1));
  readonly editLevelLabel = computed(() => this.reference.levelLabel(this.selectedLevel()));
  readonly editLevelDef   = computed<LevelRef | undefined>(() => this.reference.levelDef(this.selectedLevel()));

  readonly rankLabel  = computed(() => {
    const r = this.stats()?.rank;
    return r != null ? `#${r}` : '—';
  });
  readonly deltaLabel = computed(() => {
    const d = this.stats()?.ratingDelta;
    if (!d) return null;
    return d > 0 ? `+${d}` : `${d}`;
  });
  readonly deltaUp   = computed(() => (this.stats()?.ratingDelta ?? 0) > 0);
  readonly deltaDown = computed(() => (this.stats()?.ratingDelta ?? 0) < 0);

  // ── Valeurs pré-formatées pour les tuiles de stats ──
  readonly matchesHint = computed(() => {
    const s = this.stats();
    if (!s || s.matchesPlayed === 0) return 'Aucun encore';
    return `${s.wins}V · ${s.losses}D`;
  });
  readonly winPctValue = computed(() => {
    const s = this.stats();
    return !s || s.matchesPlayed === 0 ? '—' : `${s.winRate}%`;
  });
  readonly winPctPositive = computed(() => (this.stats()?.winRate ?? 0) >= 50);
  readonly winPctHint = computed(() => ((this.stats()?.matchesPlayed ?? 0) > 0 ? this.levelLabel() : ''));
  readonly rankHint = computed(() => {
    const s = this.stats();
    if (!s || s.rank == null) return '5 matchs requis';
    if (this.deltaLabel()) return `${this.deltaLabel()} au dernier match`;
    const best = this.profile()?.bestRanking;
    return best ? `Meilleur : #${best}` : '';
  });

  readonly form = this.fb.group({
    name:    ['', [Validators.required, Validators.minLength(2), Validators.maxLength(50)]],
    bio:     [''],
    age:     this.fb.control<number | null>(null),
    gender:  this.fb.control<'homme' | 'femme' | ''>(''),
    phone:   [''],
    city:    [''],
    clubId:  [''],
    racquet: [''],
  });

  ngOnInit(): void {
    this.membersService.getMe().subscribe({
      next: (data) => { this.profile.set(data); this.loading.set(false); },
      error: () => { this.error.set('Impossible de charger le profil.'); this.loading.set(false); },
    });
    this.matchesService.getMyStats().subscribe({ next: (s) => this.stats.set(s) });
    this.matchesService.getUpcoming().subscribe({ next: (list) => this.nextMatch.set(list[0] ?? null) });
  }

  formatDuration(min: number | null): string {
    if (!min) return '';
    const h = Math.floor(min / 60), m = min % 60;
    return h > 0 ? (m > 0 ? `${h}h${m}` : `${h}h`) : `${m}min`;
  }

  startEdit(): void {
    const p = this.profile();
    if (!p) return;
    this.form.patchValue({
      name: p.name, bio: p.bio ?? '', age: p.age ?? null, gender: p.gender ?? '',
      phone: p.phone ?? '', city: p.city ?? '', clubId: p.club?.id ?? '', racquet: p.racquet ?? '',
    });
    this.selectedLevel.set(p.level);
    this.selectedCourts.set([...p.preferredCourts]);
    this.selectedTimes.set([...p.preferredTimes]);
    this.editing.set(true);
    this.error.set('');
  }

  cancelEdit(): void { this.editing.set(false); this.error.set(''); this.avatarPreview.set(null); }

  triggerFileInput(): void { this.fileInput.nativeElement.click(); }

  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => this.avatarPreview.set(e.target?.result as string);
    reader.readAsDataURL(file);

    this.uploadingAvatar.set(true);
    this.membersService.uploadAvatar(file).subscribe({
      next: (updated) => {
        this.profile.set(updated);
        this.uploadingAvatar.set(false);
      },
      error: () => {
        this.avatarPreview.set(null);
        this.uploadingAvatar.set(false);
        this.error.set('Erreur lors du téléchargement de la photo.');
      },
    });
  }

  setLevel(v: number): void { this.selectedLevel.set(v); }

  toggleCourt(c: string): void {
    this.selectedCourts.update(l => l.includes(c) ? l.filter(x => x !== c) : [...l, c]);
  }

  toggleTime(t: string): void {
    this.selectedTimes.update(l => l.includes(t) ? l.filter(x => x !== t) : [...l, t]);
  }

  hasCourt(c: string): boolean { return this.selectedCourts().includes(c); }
  hasTime(t: string):  boolean { return this.selectedTimes().includes(t); }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');

    const raw = this.form.getRawValue();
    const dto: UpdateProfilePayload = {
      name:    raw.name ?? undefined,
      bio:     raw.bio     || null,
      age:     raw.age     || null,
      gender:  raw.gender  || null,
      phone:   raw.phone   || null,
      city:    raw.city    || null,
      clubId:  raw.clubId  || null,
      racquet: raw.racquet || null,
      ...(this.levelEditable() ? { level: this.selectedLevel() } : {}),
      preferredCourts: this.selectedCourts(),
      preferredTimes:  this.selectedTimes(),
    };

    this.membersService.updateMe(dto).subscribe({
      next: (updated) => {
        // PATCH renvoie le profil sans `levelEditable` : on conserve celui déjà connu.
        const prev = this.profile();
        this.profile.set(prev ? { ...prev, ...updated } : updated);
        this.editing.set(false);
        this.saving.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(err.error?.error ?? 'Erreur lors de la sauvegarde.');
        this.saving.set(false);
      },
    });
  }
}
