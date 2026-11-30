import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SlicePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminService } from '../../../core/services/admin.service';
import type {
  AdminMember,
  AdminTournament,
  Bracket,
  BracketMatch,
  BracketPlayer,
  TournamentGenderRule,
  TournamentPayload,
  TournamentRegistrant,
  TournamentStatus,
} from '../../../core/models/admin.model';
import type { LicenceCategory } from '../../../core/services/licence.service';
import {
  completedSetWinner, decidingSetIndex, validateScore,
  type MatchFormat, type MatchOutcome, type ScoreResult, type Side,
} from '../../../core/score.rules';
import { TOURNAMENT_CATEGORY_OPTIONS, categoryLabel, pointsPreview } from '../../../core/models/ranking.model';

const LICENCE_CATEGORY_OPTIONS: { value: LicenceCategory; label: string }[] = [
  { value: 'adulte', label: 'Adulte' },
  { value: 'jeunes', label: 'Jeunes' },
  { value: 'decouverte_adultes', label: 'Découverte – Adultes' },
  { value: 'decouverte_jeunes', label: 'Découverte – Jeunes' },
  { value: 'ecole', label: 'Enfants – École de tennis' },
  { value: 'coach', label: 'Coach' },
];

interface EditableRegistrant extends TournamentRegistrant {
  _points: number;
  _position: number | null;
}

function emptyDraft(): TournamentPayload {
  return {
    name: '',
    description: null,
    location: null,
    startDate: '',
    endDate: '',
    registrationDeadline: null,
    status: 'open',
    genderRule: null,
    maxLevel: null,
    category: 'club',
    maxPlayers: null,
    setsToWin: 2,
    decidingSetFormat: 'set',
    allowedLicenceCategories: [],
  };
}

const STATUS_LABEL: Record<TournamentStatus, string> = {
  upcoming: 'À venir',
  open: 'Inscriptions ouvertes',
  closed: 'Inscriptions closes',
  completed: 'Terminé',
};

const STATUS_DOT: Record<TournamentStatus, string> = {
  upcoming: '',
  open: 'on',
  closed: 'warn',
  completed: 'off',
};

const STATUSES: TournamentStatus[] = ['upcoming', 'open', 'closed', 'completed'];

@Component({
  selector: 'app-tournaments-panel',
  standalone: true,
  imports: [FormsModule, SlicePipe],
  styleUrl: '../admin-shared.css',
  styles: [`
    .tp-licence-categories { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-top: var(--space-2); }

    .tp-registrants { display: flex; flex-direction: column; gap: var(--space-2); }
    .tp-reg-row { display: grid; grid-template-columns: 1fr 140px 80px auto; gap: var(--space-2); align-items: center; }
    .tp-reg-row label { font-size: var(--text-sm); }
    .tp-reg-row input {
      width: 100%; min-width: 0; padding: 6px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm);
      font: inherit; font-size: var(--text-sm); background: var(--color-surface); color: var(--color-ink);
    }
    @media (max-width: 560px) {
      .tp-reg-row { grid-template-columns: 1fr 1fr auto; row-gap: 4px; padding: 8px 0; border-bottom: 1px solid var(--color-border-light); }
      .tp-reg-row > label { grid-column: 1 / -1; }
      /* Tableau tiré : nom + tour atteint à gauche, points et action à droite, sur 2 lignes compactes. */
      .tp-reg-row.tp-reg-auto { grid-template-columns: 1fr auto auto; column-gap: 10px; }
      .tp-reg-row.tp-reg-auto > label { grid-column: 1; }
      .tp-reg-row.tp-reg-auto > .tp-reg-outcome-txt { grid-column: 1; grid-row: 2; font-size: var(--text-xs) !important; }
      .tp-reg-row.tp-reg-auto > .tp-reg-pts { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
      .tp-reg-row.tp-reg-auto > button { grid-column: 3; grid-row: 1 / span 2; align-self: center; }
      .tp-score-grid { --set-w: 42px; gap: 5px; }
      .tp-score-grid input { font-size: var(--text-base); height: 38px; }
      .tp-score-name { font-size: var(--text-xs); }
      .tp-set-head { font-size: 10px; }
      .tp-outcome button { padding: 6px 10px; }
    }

    .tp-add-registrant {
      display: flex; flex-direction: column; gap: var(--space-2);
      padding: var(--space-3); background: var(--color-cream); border-radius: var(--radius-md);
    }
    .tp-add-row { display: flex; gap: var(--space-2); flex-wrap: wrap; }
    .tp-add-row input {
      flex: 1; min-width: 160px; padding: 7px 10px; border: 1px solid var(--color-border);
      border-radius: var(--radius-md); font-size: var(--text-sm); font-family: var(--font-body);
      background: var(--color-surface); color: var(--color-ink);
    }
    .tp-member-matches { display: flex; flex-direction: column; gap: 2px; }
    .tp-member-match {
      display: flex; justify-content: space-between; gap: var(--space-2);
      padding: 6px 10px; border: 1px solid var(--color-border-light); border-radius: var(--radius-sm);
      background: var(--color-surface); cursor: pointer; font: inherit; text-align: left;
    }
    .tp-member-match:hover:not(:disabled) { border-color: var(--color-accent); }
    .tp-member-match:disabled { opacity: 0.5; cursor: not-allowed; }

    .tp-bracket-scroll { overflow-x: auto; padding-bottom: var(--space-2); }
    .tp-bracket { display: grid; width: max-content; min-width: 100%; }
    .tp-round-label { grid-row: 1; font-size: var(--text-xs); color: var(--color-muted); font-weight: 700; padding: 0 4px var(--space-2); }
    .tp-match {
      align-self: center; margin: 4px 0; padding: 0; text-align: left; font: inherit; color: inherit;
      display: flex; flex-direction: column; overflow: hidden; cursor: pointer;
      background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md);
    }
    .tp-match:hover:not(:disabled) { border-color: var(--color-ink); }
    .tp-match:disabled { cursor: default; }
    .tp-match:focus-visible { outline: 2px solid var(--color-ink); outline-offset: 2px; }
    .tp-match-final { box-shadow: 0 0 0 1px var(--color-ink); border-color: var(--color-ink); }
    .tp-match-todo { border-style: dashed; border-color: var(--color-ink-light); }
    .tp-match-active { border-color: var(--color-ink); box-shadow: 0 0 0 2px var(--color-accent); }
    .tp-player { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; font-size: 12.5px; color: var(--color-ink-light); min-width: 0; }
    .tp-player + .tp-player { border-top: 1px solid var(--color-border-light); }
    .tp-player-win { font-weight: 700; color: var(--color-ink); background: rgba(217, 236, 60, 0.18); }
    .tp-player-lose { color: var(--color-muted); }
    .tp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tp-tbd { font-size: 11.5px; color: var(--color-muted); }
    .tp-seed {
      flex-shrink: 0; margin-left: auto; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: var(--radius-full);
      background: var(--color-deep-forest); color: var(--color-accent); font-family: var(--font-display);
    }
    .tp-score { padding: 3px 10px; font-size: 10.5px; color: var(--color-muted); font-variant-numeric: tabular-nums; border-top: 1px solid var(--color-border-light); background: var(--color-cream); }
    .tp-score-todo { font-weight: 700; color: var(--color-ink); background: rgba(217, 236, 60, 0.35); }
    .tp-conn { position: relative; }
    .tp-conn::before, .tp-conn::after { content: ''; position: absolute; border-color: var(--color-border); border-style: solid; border-width: 0; }
    .tp-conn-top::before { left: 0; width: 50%; top: 50%; bottom: 0; border-top-width: 1px; border-right-width: 1px; }
    .tp-conn-top::after { left: 50%; right: 0; bottom: -1px; border-bottom-width: 1px; }
    .tp-conn-bottom::before { left: 0; width: 50%; top: 0; height: 50%; border-bottom-width: 1px; border-right-width: 1px; }
    .tp-conn-done::before { border-color: var(--color-ink-light); }
    .tp-match-edit {
      margin-top: var(--space-3); padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-2);
      border: 1px solid var(--color-ink); border-radius: var(--radius-md); background: var(--color-surface);
    }
    .tp-edit-head { display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
    .tp-edit-actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }
    .tp-edit-actions > * { flex: 1 1 180px; justify-content: center; }
    .tp-match-edit input {
      padding: 6px 9px; border: 1px solid var(--color-border); border-radius: var(--radius-sm);
      font-size: var(--text-sm); font-family: var(--font-body); background: var(--color-surface);
    }
    .tp-outcome { display: inline-flex; gap: 4px; padding: 3px; background: var(--color-cream); border-radius: var(--radius-full); align-self: flex-start; }
    .tp-outcome button { border: 0; background: transparent; padding: 6px 14px; border-radius: var(--radius-full); font: inherit; font-size: var(--text-sm); font-weight: 600; color: var(--color-muted); cursor: pointer; }
    .tp-outcome button.active { background: var(--color-deep-forest); color: var(--color-surface); }
    .tp-loser { display: flex; gap: var(--space-3); flex-wrap: wrap; align-items: center; font-size: var(--text-sm); }
    .tp-loser span { font-weight: 700; }
    .tp-loser label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
    .tp-score-grid { display: grid; gap: 6px; align-items: center; }
    .tp-set-head { font-size: 11px; font-weight: 700; color: var(--color-muted); text-align: center; line-height: 1.15; }
    .tp-score-name { font-size: var(--text-sm); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tp-score-grid input {
      width: var(--set-w, 52px); height: 40px; padding: 0; text-align: center; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700;
      border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-ink);
      -moz-appearance: textfield;
    }
    .tp-score-grid input::-webkit-outer-spin-button, .tp-score-grid input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    .tp-score-grid input:disabled { background: var(--color-cream); opacity: 0.45; }
    .tp-format { font-size: var(--text-xs); color: var(--color-muted); margin: 0; }
    .tp-check { margin: 0; font-size: var(--text-sm); padding: 8px 10px; border-radius: var(--radius-sm); }
    .tp-check-ok { background: rgba(30, 158, 100, 0.1); color: var(--color-positive); }
    .tp-check-ok strong { color: var(--color-ink); }
    .tp-check-err { background: rgba(193, 68, 14, 0.08); color: var(--color-error); }
    .tp-reg-outcome { display: inline-flex; align-items: center; gap: 6px; }
    .tp-reg-name { display: inline-flex; align-items: center; gap: 6px; }
    .tp-reg-name .tp-seed { margin-left: 0; }

    .tp-swap-row { display: flex; flex-direction: column; gap: 3px; margin-top: var(--space-2); padding-top: var(--space-2); border-top: 1px dashed var(--color-border-light); }
    .tp-swap-select {
      width: 100%; padding: 4px 6px; border: 1px solid var(--color-border); border-radius: var(--radius-sm);
      font-size: 11px; font-family: var(--font-body); background: var(--color-surface); color: var(--color-ink);
    }
  `],
  template: `
    @if (!editing()) {
      <div class="panel">
        <!-- ═══ LISTE ═══ -->
        <div class="admin-toolbar">
          <button class="btn btn-primary btn-sm" (click)="newTournament()">Nouveau tournoi</button>
          <span class="spacer"></span>
        </div>
        <div class="admin-filters">
          <button class="admin-chip" [class.active]="statusFilter() === null" (click)="statusFilter.set(null)">Tous</button>
          @for (s of statuses; track s) {
            <button class="admin-chip" [class.active]="statusFilter() === s" (click)="statusFilter.set(s)">{{ statusLabel(s) }}</button>
          }
        </div>

        @if (loading()) {
          <p class="panel-loading">Chargement…</p>
        } @else if (visible().length === 0) {
          <p class="panel-empty">Aucun tournoi{{ statusFilter() ? ' pour ce filtre' : '' }}.</p>
        } @else {
          <div class="admin-table">
            @for (t of visible(); track t.id) {
              <button class="admin-table-row" (click)="edit(t)">
                <div class="admin-row-main">
                  <div class="admin-row-title">{{ t.name }}</div>
                  <div class="admin-row-meta">
                    <span class="status-text"><span class="status-dot" [class]="statusDot(t.status)"></span>{{ statusLabel(t.status) }}</span>
                    @if (rulesLabel(t)) { <span>{{ rulesLabel(t) }}</span> }
                    <span>{{ t.startDate | slice:0:10 }} → {{ t.endDate | slice:0:10 }}</span>
                    @if (t.location) { <span>{{ t.location }}</span> }
                  </div>
                </div>
                <span class="admin-row-side">{{ t._count.registrations }}@if (t.maxPlayers) { / {{ t.maxPlayers }} } inscrit{{ t._count.registrations === 1 ? '' : 's' }}</span>
                <span class="admin-row-chevron">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
                </span>
              </button>
            }
          </div>
        }
      </div>
    } @else {
      <!-- ═══ FICHE TOURNOI (page complète — le tableau a besoin de place) ═══ -->
      <div class="admin-editor">
        <div class="admin-editor-head">
          <button class="admin-back" (click)="cancel()">← Tournois</button>
        </div>
        <h2>{{ editingId() ? (draft.name || 'Tournoi') : 'Nouveau tournoi' }}</h2>

        <div class="admin-section">
              <strong>Informations</strong>
              <div class="field-row">
                <label>Nom</label>
                <input type="text" [(ngModel)]="draft.name" placeholder="Open fédéral de Cocody" />
                <label>Lieu</label>
                <input type="text" [(ngModel)]="draft.location" placeholder="Golf Club, Abidjan" />
                <label>Début</label>
                <input type="date" [(ngModel)]="draft.startDate" />
                <label>Fin</label>
                <input type="date" [(ngModel)]="draft.endDate" />
                <label>Date limite d'inscription</label>
                <input type="date" [(ngModel)]="draft.registrationDeadline" />
                <label>Nombre max de joueurs</label>
                <input type="number" min="2" max="256" [(ngModel)]="draft.maxPlayers" placeholder="Illimité" />
                <label>Statut</label>
                <select [(ngModel)]="draft.status">
                  @for (s of statuses; track s) { <option [value]="s">{{ statusLabel(s) }}</option> }
                </select>
              </div>
              <p class="panel-hint">
                Les joueurs voient le bouton « S'inscrire » au statut <strong>Inscriptions ouvertes</strong>
                (« À venir » = tournoi annoncé, inscriptions pas encore ouvertes). Les inscriptions se ferment
                ensuite toutes seules : à la fin du jour de la date limite, au début du tournoi, au tirage du
                tableau ou quand il est complet. La date limite doit être au plus tard le jour du début.
              </p>
              <label class="field-block-label">Description</label>
              <textarea rows="2" [(ngModel)]="draft.description" placeholder="Format, catégories, dotation…"></textarea>
            </div>

            <div class="admin-section">
              <strong>Classement</strong>
              <div class="field-row">
                <label>Catégorie</label>
                <select [(ngModel)]="draft.category">
                  @for (c of categoryOptions; track c.value) {
                    <option [ngValue]="c.value">{{ c.label }} — {{ c.minPlayers }} inscrits min.</option>
                  }
                </select>
                <label>Niveau du tournoi</label>
                <select [(ngModel)]="draft.maxLevel">
                  <option [ngValue]="null">Open — tous niveaux (compté N5)</option>
                  @for (l of levels; track l) { <option [ngValue]="l">Niveau {{ l }}{{ l > 1 ? ' (ouvert aux N1 à N' + l + ')' : '' }}</option> }
                </select>
              </div>
              <p class="panel-hint">
                Points en jeu : vainqueur <strong>{{ preview().winner }}</strong> · finaliste {{ preview().finalist }}
                · demi-finaliste {{ preview().semi }} · puis moitié moins à chaque tour plus tôt.
                Les joueurs peuvent s'inscrire au-dessus de leur niveau, jamais en dessous. Les points sont
                calculés automatiquement quand la finale est saisie.
              </p>
            </div>

            <div class="admin-section">
              <strong>Format des matchs</strong>
              <div class="field-row">
                <label>Nombre de sets</label>
                <select [(ngModel)]="draft.setsToWin">
                  <option [ngValue]="2">2 sets gagnants (au meilleur des 3)</option>
                  <option [ngValue]="3">3 sets gagnants (au meilleur des 5)</option>
                </select>
                <label>Set décisif</label>
                <select [(ngModel)]="draft.decidingSetFormat">
                  <option ngValue="set">Set classique</option>
                  <option ngValue="super_tiebreak">Super tie-break à 10 points</option>
                </select>
              </div>
              <p class="panel-hint">
                S'applique à tous les matchs du tableau. Le score est obligatoire à la saisie (sauf forfait) et vérifié
                selon ce format. Il ne peut plus changer une fois des scores saisis.
              </p>
            </div>

            <div class="admin-section">
              <strong>Règles d'éligibilité (optionnel)</strong>
              <div class="field-row">
                <label>Genre</label>
                <select [(ngModel)]="draft.genderRule">
                  <option [ngValue]="null">Mixte</option>
                  <option value="femme">Femmes uniquement</option>
                  <option value="homme">Hommes uniquement</option>
                </select>
              </div>
              <div class="row-actions">
                <button type="button" class="btn btn-ghost btn-sm" (click)="applyPreset('feminin')">Préremplir « Féminin »</button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="applyPreset('debutant')">Préremplir « Débutants »</button>
              </div>

              <label class="field-block-label">Licence requise (aucune case cochée = pas de restriction)</label>
              <div class="tp-licence-categories">
                @for (opt of licenceCategoryOptions; track opt.value) {
                  <label class="admin-chip" [class.active]="isLicenceCategorySelected(opt.value)">
                    <input
                      type="checkbox"
                      style="display:none"
                      [checked]="isLicenceCategorySelected(opt.value)"
                      (change)="toggleLicenceCategory(opt.value)"
                    />
                    {{ opt.label }}
                  </label>
                }
              </div>
            </div>

            @if (editingId()) {
              <div class="admin-section">
                <div class="admin-card-head">
                  <strong>Inscrits</strong>
                  <span class="text-muted" style="font-size:var(--text-sm)">
                    {{ registrants().length }}@if (draft.maxPlayers) { / {{ draft.maxPlayers }} } inscrit{{ registrants().length === 1 ? '' : 's' }}
                  </span>
                </div>

                <div class="tp-add-registrant">
                  <div class="tp-add-row">
                    <input type="text" [(ngModel)]="guestName" placeholder="Nom du joueur (sans compte)" maxlength="80" />
                    <button class="btn btn-outline btn-sm" [disabled]="registrantBusy() || !guestName.trim()" (click)="addGuest()">
                      Ajouter sans compte
                    </button>
                  </div>
                  <div class="tp-add-row">
                    <input type="text" [ngModel]="memberQuery()" (ngModelChange)="memberQuery.set($event)" placeholder="Inscrire un membre existant…" />
                  </div>
                  @if (memberMatches().length > 0) {
                    <div class="tp-member-matches">
                      @for (m of memberMatches(); track m.id) {
                        <button class="tp-member-match" [disabled]="registrantBusy()" (click)="addExistingMember(m)">
                          <span>{{ m.name }}</span>
                          <span class="text-muted" style="font-size:var(--text-xs)">{{ m.email }}</span>
                        </button>
                      }
                    </div>
                  }
                  @if (registrantMsg()) { <p class="form-msg" [class.err]="!registrantOk()" [class.ok]="registrantOk()">{{ registrantMsg() }}</p> }
                </div>

                @if (registrantsLoading()) {
                  <p class="panel-loading">Chargement des inscrits…</p>
                } @else if (registrants().length === 0) {
                  <p class="panel-empty">Aucun inscrit pour l'instant.</p>
                } @else {
                  <div class="tp-registrants">
                    @for (r of registrantsView(); track r.user.id) {
                      <div class="tp-reg-row" [class.tp-reg-auto]="bracket()?.generated">
                        <label class="tp-reg-name">
                          {{ r.user.name }}
                          @if (seedOf(r.user.id); as sd) { <span class="tp-seed" title="Tête de série">TS {{ sd }}</span> }
                          @if (r.user.isGuest) { <span class="admin-badge">Sans compte</span> }
                        </label>
                        @if (bracket()?.generated) {
                          <span class="text-muted tp-reg-outcome-txt" style="font-size:var(--text-sm)">{{ outcomeLabel(r) }}</span>
                          <span class="tp-reg-pts" style="font-size:var(--text-sm);font-weight:600">@if (r.result) { {{ r.result.points }} pts } @else { — }</span>
                        } @else {
                          <input type="number" min="0" [(ngModel)]="r._points" placeholder="Points" />
                          <input type="number" min="1" [(ngModel)]="r._position" placeholder="Place" />
                        }
                        <button class="btn btn-ghost btn-sm" [disabled]="registrantBusy()" (click)="removeRegistrant(r)">Retirer</button>
                      </div>
                    }
                  </div>
                  @if (bracket()?.generated) {
                    <p class="panel-hint">Points calculés automatiquement à partir du tableau, dès que la finale est saisie.</p>
                  } @else {
                    @if (resultsMsg()) { <p class="form-msg" [class.err]="!resultsOk()" [class.ok]="resultsOk()">{{ resultsMsg() }}</p> }
                    <p class="panel-hint">Tournoi joué hors plateforme, sans tableau : saisis les points à la main.</p>
                    <div class="row-actions">
                      <button class="btn btn-primary btn-sm" [disabled]="savingResults()" (click)="saveResults()">
                        {{ savingResults() ? 'Enregistrement…' : 'Enregistrer les résultats (clôture)' }}
                      </button>
                    </div>
                  }
                }
              </div>
            }

            @if (editingId()) {
              <div class="admin-section">
                <div class="admin-card-head">
                  <strong>Tableau</strong>
                  @if (bracket()?.generated) {
                    <div class="row-actions">
                      <span class="status-text">
                        <span class="status-dot" [class.on]="bracketPublished()"></span>
                        {{ bracketPublished() ? 'Publié — visible des joueurs' : 'Brouillon — non visible des joueurs' }}
                      </span>
                      <button class="btn btn-outline btn-sm" [disabled]="bracketBusy()" (click)="togglePublish()">
                        {{ bracketPublished() ? 'Dépublier' : 'Publier le tableau' }}
                      </button>
                      <button class="btn btn-ghost btn-sm" [disabled]="bracketBusy()" (click)="regenerateBracket()">Relancer le tirage</button>
                    </div>
                  }
                </div>

                @if (bracketLoading()) {
                  <p class="panel-loading">Chargement du tableau…</p>
                } @else if (!bracket()?.generated) {
                  <p class="panel-hint">
                    Les mieux classés (points, puis niveau) sont têtes de série — 1 pour 4 places — et reçoivent
                    les éventuels byes ; le reste est tiré au hasard. Les vainqueurs avancent automatiquement.
                    @if (registrants().length < 2) { Il faut au moins 2 inscrits pour tirer un tableau. }
                  </p>
                  @if (bracketMsg()) { <p class="form-msg" [class.err]="!bracketOk()" [class.ok]="bracketOk()">{{ bracketMsg() }}</p> }
                  <div class="row-actions">
                    <button class="btn btn-primary btn-sm" [disabled]="bracketBusy() || registrants().length < 2" (click)="doGenerateBracket()">
                      {{ bracketBusy() ? 'Tirage…' : 'Générer le tableau (tirage au sort)' }}
                    </button>
                  </div>
                } @else {
                  @if (bracket()!.champion) {
                    <p class="form-msg ok">🏆 Vainqueur du tournoi : {{ bracket()!.champion!.name }}</p>
                  }
                  @if (bracketMsg()) { <p class="form-msg" [class.err]="!bracketOk()" [class.ok]="bracketOk()">{{ bracketMsg() }}</p> }

                  <p class="panel-hint">Clique sur un match pour saisir ou corriger son résultat. Les vainqueurs avancent automatiquement au tour suivant.</p>
                  <div class="tp-bracket-scroll">
                    <div class="tp-bracket"
                      [style.grid-template-columns]="bracketColumns(bracket()!.totalRounds)"
                      [style.grid-template-rows]="bracketRows(bracket()!.totalRounds)">
                      @for (round of bracket()!.rounds; track round.round) {
                        <div class="tp-round-label" [style.grid-column]="matchColumn(round.round)">{{ round.label }}</div>
                        @for (m of round.matches; track m.id) {
                          @if (round.round < bracket()!.totalRounds) {
                            <div class="tp-conn"
                              [class.tp-conn-top]="m.slot % 2 === 0"
                              [class.tp-conn-bottom]="m.slot % 2 === 1"
                              [class.tp-conn-done]="!!m.winner"
                              [style.grid-column]="connectorColumn(round.round)"
                              [style.grid-row]="matchGridRow(m)"></div>
                          }
                          <button type="button" class="tp-match"
                            [class.tp-match-final]="round.round === bracket()!.totalRounds"
                            [class.tp-match-todo]="!!m.playerA && !!m.playerB && !m.winner"
                            [class.tp-match-active]="matchEditing() === m.id"
                            [disabled]="!m.playerA || !m.playerB"
                            [style.grid-column]="matchColumn(round.round)"
                            [style.grid-row]="matchGridRow(m)"
                            (click)="startEditMatch(m)">
                            <span class="tp-player"
                              [class.tp-player-win]="m.playerA && m.winner?.id === m.playerA.id"
                              [class.tp-player-lose]="m.winner && m.playerA && m.winner.id !== m.playerA.id">
                              @if (m.playerA) {
                                <span class="tp-name">{{ m.playerA.name }}</span>
                                @if (bracket()!.seeds[m.playerA.id]) { <span class="tp-seed" title="Tête de série">TS {{ bracket()!.seeds[m.playerA.id] }}</span> }
                              } @else { <span class="tp-tbd">À déterminer</span> }
                            </span>
                            <span class="tp-player"
                              [class.tp-player-win]="m.playerB && m.winner?.id === m.playerB.id"
                              [class.tp-player-lose]="m.winner && m.playerB && m.winner.id !== m.playerB.id">
                              @if (m.playerB) {
                                <span class="tp-name">{{ m.playerB.name }}</span>
                                @if (bracket()!.seeds[m.playerB.id]) { <span class="tp-seed" title="Tête de série">TS {{ bracket()!.seeds[m.playerB.id] }}</span> }
                              } @else if (m.playerA && m.round === 1) { <span class="tp-tbd">Qualifié d'office (bye)</span> }
                              @else { <span class="tp-tbd">À déterminer</span> }
                            </span>
                            @if (m.scoreText) { <span class="tp-score">{{ m.scoreText }}</span> }
                            @else if (m.playerA && m.playerB && !m.winner) { <span class="tp-score tp-score-todo">Résultat à saisir</span> }
                          </button>
                        }
                      }
                    </div>
                  </div>

                  @if (editedMatch(); as em) {
                    <div class="tp-match-edit">
                      <div class="tp-edit-head">
                        <strong>{{ em.label }} — {{ em.m.playerA!.name }} vs {{ em.m.playerB!.name }}</strong>
                        <button class="btn btn-ghost btn-sm" [disabled]="matchBusy()" (click)="matchEditing.set(null)">Fermer</button>
                      </div>
                      @if (em.m.winner) {
                        <p class="panel-hint">Corriger ce résultat recalcule la suite du tableau et les points de classement.</p>
                      }
                      <div class="tp-outcome" role="radiogroup" aria-label="Type de résultat">
                        <button type="button" [class.active]="outcomeDraft === 'normal'" (click)="setOutcome('normal')">Score</button>
                        <button type="button" [class.active]="outcomeDraft === 'retired'" (click)="setOutcome('retired')">Abandon</button>
                        <button type="button" [class.active]="outcomeDraft === 'walkover'" (click)="setOutcome('walkover')">Forfait</button>
                      </div>

                      @if (outcomeDraft !== 'normal') {
                        <div class="tp-loser">
                          <span>{{ outcomeDraft === 'walkover' ? 'Qui est forfait ?' : 'Qui abandonne ?' }}</span>
                          <label><input type="radio" name="tp-loser" [checked]="loserSide === 'A'" (change)="loserSide = 'A'" /> {{ em.m.playerA!.name }}</label>
                          <label><input type="radio" name="tp-loser" [checked]="loserSide === 'B'" (change)="loserSide = 'B'" /> {{ em.m.playerB!.name }}</label>
                        </div>
                      }

                      @if (outcomeDraft !== 'walkover') {
                        <div class="tp-score-grid" [style.grid-template-columns]="'minmax(0, 1fr) repeat(' + setsDraft.length + ', var(--set-w, 52px))'">
                          <span></span>
                          @for (sd of setsDraft; track sd; let i = $index) {
                            <span class="tp-set-head">{{ isSuperTbIndex(i) ? 'Super TB' : 'Set ' + (i + 1) }}</span>
                          }
                          <span class="tp-score-name">{{ em.m.playerA!.name }}</span>
                          @for (sd of setsDraft; track sd; let i = $index) {
                            <input type="number" min="0" max="99" inputmode="numeric" [(ngModel)]="sd.a" [disabled]="setLocked(i)"
                              [attr.aria-label]="(isSuperTbIndex(i) ? 'Super tie-break' : 'Set ' + (i + 1)) + ' — ' + em.m.playerA!.name" />
                          }
                          <span class="tp-score-name">{{ em.m.playerB!.name }}</span>
                          @for (sd of setsDraft; track sd; let i = $index) {
                            <input type="number" min="0" max="99" inputmode="numeric" [(ngModel)]="sd.b" [disabled]="setLocked(i)"
                              [attr.aria-label]="(isSuperTbIndex(i) ? 'Super tie-break' : 'Set ' + (i + 1)) + ' — ' + em.m.playerB!.name" />
                          }
                        </div>
                        <p class="tp-format">{{ formatLabel() }}</p>
                      }

                      @if (scoreCheck(em.m); as chk) {
                        @if (chk.ok) {
                          <p class="tp-check tp-check-ok">Vainqueur : <strong>{{ chk.winner === 'A' ? em.m.playerA!.name : em.m.playerB!.name }}</strong> · {{ chk.text }}</p>
                        } @else if (scoreTouched()) {
                          <p class="tp-check tp-check-err">{{ chk.error }}</p>
                        }
                      }
                      <div class="tp-edit-actions">
                        <button class="btn btn-primary btn-sm" [disabled]="matchBusy() || !scoreCheck(em.m)?.ok" (click)="submitResult(em.m)">
                          {{ matchBusy() ? 'Enregistrement…' : 'Valider le résultat' }}
                        </button>
                      </div>
                      @if (em.m.round === 1 && !em.m.winner) {
                        <div class="tp-swap-row">
                          <span class="text-muted" style="font-size:var(--text-xs)">Corriger le tirage — échanger un joueur avec un autre du 1er tour :</span>
                          <div class="tp-edit-actions">
                            <select class="tp-swap-select" [ngModel]="em.m.playerA!.id" (ngModelChange)="swapPlayer(em.m.playerA!.id, $event)" [disabled]="bracketBusy()">
                              @for (p of round1Players(); track p.id) { <option [value]="p.id">{{ p.name }}{{ seedLabel(p.id) }}</option> }
                            </select>
                            <select class="tp-swap-select" [ngModel]="em.m.playerB!.id" (ngModelChange)="swapPlayer(em.m.playerB!.id, $event)" [disabled]="bracketBusy()">
                              @for (p of round1Players(); track p.id) { <option [value]="p.id">{{ p.name }}{{ seedLabel(p.id) }}</option> }
                            </select>
                          </div>
                        </div>
                      }
                    </div>
                  }
                }
              </div>
            }

        @if (msg()) { <p class="form-msg" [class.err]="!ok()" [class.ok]="ok()">{{ msg() }}</p> }

        <div class="admin-editor-actions">
          <button class="btn btn-primary btn-sm" [disabled]="busy()" (click)="save()">
            {{ busy() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
          <span class="spacer"></span>
          @if (editingId()) {
            <button class="btn btn-ghost btn-sm" style="color:var(--color-error)" [disabled]="busy()" (click)="remove()">Supprimer</button>
          }
        </div>
      </div>
    }
  `,
})
export class TournamentsPanelComponent implements OnInit {
  private readonly admin = inject(AdminService);

  readonly levels = [1, 2, 3, 4, 5];
  readonly categoryOptions = TOURNAMENT_CATEGORY_OPTIONS;

  /** Aperçu des points en jeu — méthode (pas un computed) : `draft` est un objet ngModel, pas un signal. */
  preview() {
    return pointsPreview(this.draft.maxLevel, this.draft.category);
  }
  readonly statuses = STATUSES;
  readonly licenceCategoryOptions = LICENCE_CATEGORY_OPTIONS;

  readonly tournaments = signal<AdminTournament[]>([]);
  readonly loading     = signal(true);
  readonly statusFilter = signal<TournamentStatus | null>(null);

  readonly visible = computed(() => {
    const f = this.statusFilter();
    return f ? this.tournaments().filter((t) => t.status === f) : this.tournaments();
  });

  readonly editing   = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly busy      = signal(false);
  readonly msg        = signal('');
  readonly ok         = signal(false);

  draft: TournamentPayload = emptyDraft();

  readonly registrants        = signal<EditableRegistrant[]>([]);
  readonly registrantsLoading = signal(false);
  readonly savingResults      = signal(false);
  readonly resultsMsg         = signal<string | null>(null);
  readonly resultsOk          = signal(false);

  readonly bracket          = signal<Bracket | null>(null);
  readonly bracketLoading   = signal(false);
  readonly bracketBusy      = signal(false);
  readonly bracketMsg       = signal('');
  readonly bracketOk        = signal(false);
  readonly bracketPublished = signal(false);
  readonly matchEditing     = signal<string | null>(null);
  readonly matchBusy        = signal(false);
  /** Match ouvert dans le panneau de saisie (sous le tableau). */
  readonly editedMatch = computed(() => {
    const id = this.matchEditing();
    const b = this.bracket();
    if (!id || !b) return null;
    for (const r of b.rounds) {
      const m = r.matches.find((x) => x.id === id);
      if (m && m.playerA && m.playerB) return { m, label: r.label };
    }
    return null;
  });
  /** Inscrits triés par résultat une fois le tableau joué (vainqueur en tête). */
  readonly registrantsView = computed(() => {
    const list = this.registrants();
    if (!this.bracket()?.generated) return list;
    const seeds = this.bracket()!.seeds ?? {};
    return [...list].sort((a, b) =>
      (b.result?.points ?? -1) - (a.result?.points ?? -1)
      || (seeds[a.user.id] ?? 999) - (seeds[b.user.id] ?? 999)
      || a.user.name.localeCompare(b.user.name));
  });
  setsDraft: { a: number | null; b: number | null }[] = [];
  outcomeDraft: MatchOutcome = 'normal';
  loserSide: Side | null = null;
  readonly scoreTouched = signal(false);

  readonly round1Players = computed<BracketPlayer[]>(() => {
    const b = this.bracket();
    const round1 = b?.rounds.find((r) => r.round === 1);
    if (!round1) return [];
    const seen = new Map<string, BracketPlayer>();
    for (const m of round1.matches) {
      if (m.playerA) seen.set(m.playerA.id, m.playerA);
      if (m.playerB) seen.set(m.playerB.id, m.playerB);
    }
    return [...seen.values()].sort((a, b2) => a.name.localeCompare(b2.name));
  });

  readonly allMembers      = signal<AdminMember[]>([]);
  readonly registrantBusy  = signal(false);
  readonly registrantMsg   = signal('');
  readonly registrantOk    = signal(false);
  guestName = '';
  readonly memberQuery = signal('');

  readonly memberMatches = computed(() => {
    const q = this.memberQuery().trim().toLowerCase();
    if (q.length < 2) return [];
    const registeredIds = new Set(this.registrants().map((r) => r.user.id));
    return this.allMembers()
      .filter((m) => !registeredIds.has(m.id) && m.name.toLowerCase().includes(q))
      .slice(0, 6);
  });

  ngOnInit(): void {
    this.load();
    this.admin.listMembers().subscribe({ next: (list) => this.allMembers.set(list) });
  }

  private load(): void {
    this.loading.set(true);
    this.admin.listTournaments().subscribe({
      next: (list) => { this.tournaments.set(list); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  statusLabel(s: TournamentStatus): string {
    return STATUS_LABEL[s];
  }

  statusDot(s: TournamentStatus): string {
    return STATUS_DOT[s];
  }

  rulesLabel(t: AdminTournament): string | null {
    const parts: string[] = [];
    parts.push(categoryLabel(t.category));
    parts.push(t.maxLevel != null ? `N${t.maxLevel}` : 'Open');
    if (t.genderRule) parts.push(t.genderRule === 'femme' ? 'Féminin' : 'Masculin');
    if (t.allowedLicenceCategories.length) {
      const labels = t.allowedLicenceCategories.map((c) => LICENCE_CATEGORY_OPTIONS.find((o) => o.value === c)?.label ?? c);
      parts.push(`Licence ${labels.join('/')}`);
    }
    return parts.length ? parts.join(' · ') : null;
  }

  applyPreset(preset: 'feminin' | 'debutant'): void {
    if (preset === 'feminin') this.draft.genderRule = 'femme';
    if (preset === 'debutant') this.draft.maxLevel = 2;
  }

  isLicenceCategorySelected(category: LicenceCategory): boolean {
    return (this.draft.allowedLicenceCategories ?? []).includes(category);
  }

  toggleLicenceCategory(category: LicenceCategory): void {
    const current = this.draft.allowedLicenceCategories ?? [];
    this.draft.allowedLicenceCategories = current.includes(category)
      ? current.filter((c) => c !== category)
      : [...current, category];
  }

  newTournament(): void {
    this.draft = emptyDraft();
    this.editingId.set(null);
    this.msg.set('');
    this.registrants.set([]);
    this.bracket.set(null);
    this.bracketPublished.set(false);
    this.matchEditing.set(null);
    this.guestName = '';
    this.memberQuery.set('');
    this.registrantMsg.set('');
    this.editing.set(true);
  }

  edit(t: AdminTournament): void {
    this.draft = {
      name: t.name,
      description: t.description,
      location: t.location,
      startDate: (t.startDate ?? '').slice(0, 10),
      endDate: (t.endDate ?? '').slice(0, 10),
      registrationDeadline: t.registrationDeadline ? t.registrationDeadline.slice(0, 10) : null,
      status: t.status,
      genderRule: t.genderRule,
      maxLevel: t.maxLevel,
      category: t.category,
      maxPlayers: t.maxPlayers,
      setsToWin: t.setsToWin,
      decidingSetFormat: t.decidingSetFormat,
      allowedLicenceCategories: [...t.allowedLicenceCategories],
    };
    this.editingId.set(t.id);
    this.msg.set('');
    this.resultsMsg.set(null);
    this.bracketMsg.set('');
    this.bracketPublished.set(t.bracketPublished);
    this.matchEditing.set(null);
    this.guestName = '';
    this.memberQuery.set('');
    this.registrantMsg.set('');
    this.editing.set(true);
    this.loadRegistrants(t.id);
    this.loadBracket(t.id);
  }

  cancel(): void {
    this.editing.set(false);
  }

  save(): void {
    if (!this.draft.name?.trim() || !this.draft.startDate || !this.draft.endDate) {
      this.fail("Nom, date de début et de fin sont obligatoires.");
      return;
    }
    this.busy.set(true);
    this.msg.set('');
    const payload: TournamentPayload = {
      ...this.draft,
      name: this.draft.name.trim(),
      description: this.draft.description?.trim() || null,
      location: this.draft.location?.trim() || null,
      registrationDeadline: this.draft.registrationDeadline || null,
    };
    const id = this.editingId();
    const req = id ? this.admin.updateTournament(id, payload) : this.admin.createTournament(payload);
    req.subscribe({
      next: (t) => {
        this.busy.set(false);
        this.ok.set(true);
        this.msg.set('Enregistré ✓');
        this.editingId.set(t.id);
        this.load();
      },
      error: (err: HttpErrorResponse) => this.fail(err.error?.error ?? 'Erreur lors de l\'enregistrement.'),
    });
  }

  remove(): void {
    const id = this.editingId();
    const t = this.tournaments().find((x) => x.id === id);
    if (!id || !confirm(`Supprimer « ${t?.name ?? 'ce tournoi'} » ?`)) return;
    this.busy.set(true);
    this.admin.deleteTournament(id).subscribe({
      next: () => {
        this.busy.set(false);
        this.editing.set(false);
        this.load();
      },
      error: (err: HttpErrorResponse) => this.fail(err.error?.error ?? 'Suppression impossible.'),
    });
  }

  private loadRegistrants(id: string): void {
    this.registrantsLoading.set(true);
    this.admin.getTournamentRegistrations(id).subscribe({
      next: (view) => {
        this.applyRegistrations(view);
        this.registrantsLoading.set(false);
      },
      error: () => this.registrantsLoading.set(false),
    });
  }

  saveResults(): void {
    const id = this.editingId();
    if (!id) return;
    this.savingResults.set(true);
    this.resultsMsg.set(null);
    const results = this.registrants().map((r) => ({
      userId: r.user.id,
      points: r._points,
      position: r._position,
    }));
    this.admin.setTournamentResults(id, results).subscribe({
      next: () => {
        this.savingResults.set(false);
        this.resultsOk.set(true);
        this.resultsMsg.set('Résultats enregistrés — tournoi clôturé ✓');
        this.load();
        this.loadRegistrants(id);
      },
      error: (err: HttpErrorResponse) => {
        this.savingResults.set(false);
        this.resultsOk.set(false);
        this.resultsMsg.set(err.error?.error ?? 'Erreur.');
      },
    });
  }

  /** Après le tirage, ajouter / retirer un joueur annule le tableau (à retirer). */
  private confirmRosterChange(action: string): boolean {
    if (!this.bracket()?.generated) return true;
    return confirm(`Le tableau est déjà tiré. ${action} l'annule : il faudra relancer le tirage (et republier). Continuer ?`);
  }

  private afterRosterChange(id: string, msg: string): void {
    const hadDraw = !!this.bracket()?.generated;
    this.registrantBusy.set(false);
    this.registrantOk.set(true);
    this.registrantMsg.set(hadDraw ? `${msg} — tableau annulé, relance le tirage.` : msg);
    if (hadDraw) { this.bracketPublished.set(false); this.loadBracket(id); this.load(); }
  }

  addGuest(): void {
    const id = this.editingId();
    const name = this.guestName.trim();
    if (!id || !name || !this.confirmRosterChange('Ajouter un joueur')) return;
    this.registrantBusy.set(true);
    this.registrantMsg.set('');
    this.admin.addTournamentRegistrant(id, { name }).subscribe({
      next: (view) => {
        this.applyRegistrations(view);
        this.afterRosterChange(id, `${name} ajouté ✓`);
        this.guestName = '';
      },
      error: (err: HttpErrorResponse) => this.registrantFail(err.error?.error ?? "Impossible d'ajouter ce joueur."),
    });
  }

  addExistingMember(m: AdminMember): void {
    const id = this.editingId();
    if (!id || !this.confirmRosterChange('Ajouter un joueur')) return;
    this.registrantBusy.set(true);
    this.registrantMsg.set('');
    this.admin.addTournamentRegistrant(id, { userId: m.id }).subscribe({
      next: (view) => {
        this.applyRegistrations(view);
        this.afterRosterChange(id, `${m.name} inscrit ✓`);
        this.memberQuery.set('');
      },
      error: (err: HttpErrorResponse) => this.registrantFail(err.error?.error ?? "Impossible d'inscrire ce membre."),
    });
  }

  removeRegistrant(r: EditableRegistrant): void {
    const id = this.editingId();
    if (!id) return;
    if (this.bracket()?.generated ? !this.confirmRosterChange(`Retirer ${r.user.name}`) : !confirm(`Retirer « ${r.user.name} » du tournoi ?`)) return;
    this.registrantBusy.set(true);
    this.registrantMsg.set('');
    this.admin.removeTournamentRegistrant(id, r.user.id).subscribe({
      next: (view) => {
        this.applyRegistrations(view);
        this.afterRosterChange(id, `${r.user.name} retiré ✓`);
      },
      error: (err: HttpErrorResponse) => this.registrantFail(err.error?.error ?? 'Retrait impossible.'),
    });
  }

  private applyRegistrations(view: { registrations: TournamentRegistrant[] }): void {
    this.registrants.set(
      view.registrations.map((r) => ({
        ...r,
        _points: r.result?.points ?? 0,
        _position: r.result?.position ?? null,
      })),
    );
  }

  private registrantFail(m: string): void {
    this.registrantBusy.set(false);
    this.registrantOk.set(false);
    this.registrantMsg.set(m);
  }

  private loadBracket(id: string): void {
    this.bracketLoading.set(true);
    this.admin.getBracket(id).subscribe({
      next: (b) => { this.bracket.set(b); this.bracketLoading.set(false); },
      error: () => this.bracketLoading.set(false),
    });
  }

  doGenerateBracket(): void {
    const id = this.editingId();
    if (!id) return;
    this.bracketBusy.set(true);
    this.bracketMsg.set('');
    this.admin.generateBracket(id).subscribe({
      next: (b) => {
        this.bracket.set(b);
        this.bracketBusy.set(false);
        this.bracketOk.set(true);
        this.bracketMsg.set('Tableau tiré au sort ✓');
      },
      error: (err: HttpErrorResponse) => {
        this.bracketBusy.set(false);
        this.bracketOk.set(false);
        this.bracketMsg.set(err.error?.error ?? 'Erreur lors du tirage.');
      },
    });
  }

  regenerateBracket(): void {
    const id = this.editingId();
    if (!id || !confirm('Refaire le tirage ? Les scores déjà saisis seront perdus.')) return;
    this.bracketBusy.set(true);
    this.bracketMsg.set('');
    this.admin.generateBracket(id, true).subscribe({
      next: (b) => {
        this.bracket.set(b);
        this.bracketPublished.set(false);
        this.bracketBusy.set(false);
        this.bracketOk.set(true);
        this.bracketMsg.set('Tableau retiré au sort ✓');
      },
      error: (err: HttpErrorResponse) => {
        this.bracketBusy.set(false);
        this.bracketOk.set(false);
        this.bracketMsg.set(err.error?.error ?? 'Erreur lors du tirage.');
      },
    });
  }

  startEditMatch(m: BracketMatch): void {
    const total = this.matchFormat().setsToWin * 2 - 1;
    const prev = m.sets ?? [];
    this.setsDraft = Array.from({ length: total }, (_, i) => ({ a: prev[i]?.[0] ?? null, b: prev[i]?.[1] ?? null }));
    this.outcomeDraft = m.outcome ?? 'normal';
    // Forfait / abandon : on retrouve le perdant à partir du vainqueur enregistré.
    this.loserSide = m.outcome && m.outcome !== 'normal' && m.winner
      ? (m.winner.id === m.playerA?.id ? 'B' : 'A')
      : null;
    this.scoreTouched.set(false);
    this.matchEditing.set(m.id);
  }

  matchFormat(): MatchFormat {
    const f = this.bracket()?.format;
    return { setsToWin: f?.setsToWin ?? 2, decidingSetFormat: (f?.decidingSetFormat ?? 'set') as MatchFormat['decidingSetFormat'] };
  }

  formatLabel(): string {
    const f = this.matchFormat();
    const deciding = f.decidingSetFormat === 'super_tiebreak' ? 'set décisif en super tie-break (10 points)' : 'set décisif classique';
    return `${f.setsToWin} sets gagnants · ${deciding}. Sets classiques : 6-x avec 2 jeux d'écart, 7-5 ou 7-6.`;
  }

  isSuperTbIndex(i: number): boolean {
    const f = this.matchFormat();
    return f.decidingSetFormat === 'super_tiebreak' && i === decidingSetIndex(f);
  }

  setOutcome(o: MatchOutcome): void {
    this.outcomeDraft = o;
    if (o === 'normal') this.loserSide = null;
  }

  /** Un set n'est saisissable que si le match n'est pas déjà gagné avant lui (score normal). */
  setLocked(i: number): boolean {
    const f = this.matchFormat();
    const wins = { A: 0, B: 0 };
    for (let k = 0; k < i; k++) {
      const sd = this.setsDraft[k];
      if (sd.a == null || sd.b == null) return false; // set précédent pas encore saisi
      const w = completedSetWinner([sd.a, sd.b], this.isSuperTbIndex(k));
      if (w) wins[w]++;
    }
    return wins.A >= f.setsToWin || wins.B >= f.setsToWin;
  }

  /** Validation en direct (mêmes règles que le serveur). */
  scoreCheck(m: BracketMatch): ScoreResult | null {
    if (!m.playerA || !m.playerB) return null;
    const sets: [number, number][] = [];
    for (let i = 0; i < this.setsDraft.length; i++) {
      const sd = this.setsDraft[i];
      const hasA = sd.a != null && String(sd.a) !== '';
      const hasB = sd.b != null && String(sd.b) !== '';
      if (!hasA && !hasB) break;
      if (hasA !== hasB) return { ok: false, error: `Set ${i + 1} : saisis les jeux des deux joueurs.` };
      if (this.setLocked(i)) break;
      sets.push([Number(sd.a), Number(sd.b)]);
    }
    if (sets.length > 0 || this.loserSide) this.markTouched();
    const winner: Side | null = this.loserSide ? (this.loserSide === 'A' ? 'B' : 'A') : null;
    return validateScore({ outcome: this.outcomeDraft, sets: this.outcomeDraft === 'walkover' ? [] : sets, winner }, this.matchFormat());
  }

  private markTouched(): void {
    if (!this.scoreTouched()) queueMicrotask(() => this.scoreTouched.set(true));
  }

  submitResult(m: BracketMatch): void {
    const id = this.editingId();
    const chk = this.scoreCheck(m);
    if (!id || !chk?.ok || !m.playerA || !m.playerB) return;
    const sets: [number, number][] = this.outcomeDraft === 'walkover' ? [] : this.setsDraft
      .map((sd, i) => ({ sd, i }))
      .filter(({ sd, i }) => sd.a != null && sd.b != null && String(sd.a) !== '' && String(sd.b) !== '' && !this.setLocked(i))
      .map(({ sd }) => [Number(sd.a), Number(sd.b)] as [number, number]);
    const winnerId = chk.winner === 'A' ? m.playerA.id : m.playerB.id;
    this.matchBusy.set(true);
    this.admin.setMatchResult(id, m.id, { outcome: this.outcomeDraft, sets, winnerId: this.outcomeDraft === 'normal' ? null : winnerId }).subscribe({
      next: (b) => {
        this.bracket.set(b);
        this.matchBusy.set(false);
        this.matchEditing.set(null);
        this.bracketOk.set(true);
        this.bracketMsg.set(b.champion ? 'Finale enregistrée ✓ — points de classement calculés.' : 'Résultat enregistré ✓');
        // Les points (et le statut « terminé ») sont recalculés côté serveur à chaque score.
        this.loadRegistrants(id);
        this.load();
      },
      error: (err: HttpErrorResponse) => {
        this.matchBusy.set(false);
        this.bracketOk.set(false);
        this.bracketMsg.set(err.error?.error ?? 'Erreur lors de la saisie.');
      },
    });
  }

  swapPlayer(currentId: string, newId: string): void {
    const id = this.editingId();
    if (!id || !newId || newId === currentId) return;
    this.bracketBusy.set(true);
    this.bracketMsg.set('');
    this.admin.swapBracketPlayers(id, { userIdA: currentId, userIdB: newId }).subscribe({
      next: (b) => {
        this.bracket.set(b);
        this.bracketBusy.set(false);
        this.bracketOk.set(true);
        this.bracketMsg.set('Joueurs échangés ✓');
      },
      error: (err: HttpErrorResponse) => {
        this.bracketBusy.set(false);
        this.bracketOk.set(false);
        this.bracketMsg.set(err.error?.error ?? "Erreur lors de l'échange.");
      },
    });
  }

  togglePublish(): void {
    const id = this.editingId();
    if (!id) return;
    const next = !this.bracketPublished();
    this.bracketBusy.set(true);
    this.bracketMsg.set('');
    this.admin.setBracketPublished(id, next).subscribe({
      next: (b) => {
        this.bracket.set(b);
        this.bracketPublished.set(next);
        this.bracketBusy.set(false);
        this.bracketOk.set(true);
        this.bracketMsg.set(next ? 'Tableau publié ✓ — visible des joueurs.' : 'Tableau dépublié.');
      },
      error: (err: HttpErrorResponse) => {
        this.bracketBusy.set(false);
        this.bracketOk.set(false);
        this.bracketMsg.set(err.error?.error ?? 'Erreur.');
      },
    });
  }

  /** « (TS 1) » si le joueur est tête de série dans le tableau courant. */
  /** Disposition du tableau : mêmes calculs que la fiche publique (colonnes match / liaison, lignes fixes). */
  matchColumn(round: number): number { return (round - 1) * 2 + 1; }
  connectorColumn(round: number): number { return round * 2; }
  matchGridRow(m: BracketMatch): string {
    const span = 2 ** m.round;
    return `${m.slot * span + 2} / span ${span}`;
  }
  bracketColumns(totalRounds: number): string {
    const cols: string[] = [];
    for (let r = 1; r <= totalRounds; r++) {
      cols.push('minmax(150px, 1fr)');
      if (r < totalRounds) cols.push('22px');
    }
    return cols.join(' ');
  }
  bracketRows(totalRounds: number): string {
    return `auto repeat(${2 ** totalRounds}, 48px)`;
  }

  /** Tour atteint, comme dans le classement (« Finaliste », « Quart de finale »…). */
  outcomeLabel(r: TournamentRegistrant): string {
    const res = r.result;
    if (!res) return '—';
    if (res.position === 1) return 'Vainqueur';
    const total = this.bracket()?.totalRounds ?? 0;
    if (res.roundReached != null && total > 0) {
      switch (total - res.roundReached) {
        case 0: return 'Finaliste';
        case 1: return 'Demi-finaliste';
        case 2: return 'Quart de finale';
        case 3: return 'Huitième de finale';
        case 4: return 'Seizième de finale';
        default: return `Tour ${res.roundReached}`;
      }
    }
    return res.position != null ? `Place ${res.position}` : '—';
  }

  seedOf(userId: string): number | null {
    return this.bracket()?.seeds?.[userId] ?? null;
  }

  seedLabel(userId: string): string {
    const n = this.bracket()?.seeds?.[userId];
    return n ? ` (TS ${n})` : '';
  }

  private fail(m: string): void {
    this.busy.set(false);
    this.ok.set(false);
    this.msg.set(m);
  }
}
