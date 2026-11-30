import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CourtsService,
  type AdminCourt,
  type AdminSite,
  type BookingSettings,
  type CourtPayload,
  type Planning,
  type PlanningSlot,
  type WeekHours,
} from '../../../core/services/courts.service';

type Sub = 'planning' | 'sites' | 'reglages';

const DAYS: { key: string; label: string }[] = [
  { key: '1', label: 'Lundi' }, { key: '2', label: 'Mardi' }, { key: '3', label: 'Mercredi' },
  { key: '4', label: 'Jeudi' }, { key: '5', label: 'Vendredi' }, { key: '6', label: 'Samedi' }, { key: '0', label: 'Dimanche' },
];

const SURFACES: { value: string; label: string }[] = [
  { value: 'dur', label: 'Dur' }, { value: 'terre_battue', label: 'Terre battue' },
  { value: 'gazon', label: 'Gazon' }, { value: 'synthetique', label: 'Synthétique' },
];

interface HoursRow { key: string; label: string; open: boolean; from: number; to: number }
interface CourtRow { key: string; id?: string; name: string; surface: string | null; covered: boolean; lights: boolean; active: boolean }
/** Brouillon d'un site en cours d'édition — rien n'est envoyé avant « Enregistrer le site ». */
interface SiteDraft {
  clubId: string; name: string; isNew: boolean; bookable: boolean;
  rate: number | null; hours: HoursRow[]; courts: CourtRow[];
}

const fmtHour = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const fmtLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * Location des terrains fédéraux — admin (Lot 1, 17/11/2026) :
 * planning du jour par site, désignation des sites FIT, tarif horaire, horaires
 * d'ouverture, terrains, réglages globaux (avance max, plafond, délai du crédit).
 */
@Component({
  selector: 'app-courts-panel',
  standalone: true,
  imports: [FormsModule],
  styleUrl: '../admin-shared.css',
  styles: [`
    .cp-toolbar-select, .cp-date {
      padding: 7px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md);
      font: inherit; font-size: var(--text-sm); background: var(--color-surface); color: var(--color-ink);
    }
    .cp-sub { display: flex; gap: 4px; margin-bottom: var(--space-4); flex-wrap: wrap; }
    .cp-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-2); margin: var(--space-3) 0; }
    .cp-kpi { background: var(--color-cream); border-radius: var(--radius-md); padding: 10px 12px; }
    .cp-kpi strong { display: block; font-family: var(--font-display); font-size: var(--text-xl); }
    .cp-kpi span { font-size: var(--text-xs); color: var(--color-muted); }
    @media (max-width: 640px) { .cp-kpis { grid-template-columns: repeat(2, 1fr); } }

    .cp-grid-wrap { overflow-x: auto; }
    .cp-grid { border-collapse: separate; border-spacing: 4px; min-width: 100%; }
    .cp-grid th { font-size: var(--text-xs); font-weight: 700; text-align: center; padding: 0 2px 2px; white-space: nowrap; }
    .cp-grid th.cp-h { text-align: right; color: var(--color-muted); font-weight: 600; width: 48px; }
    .cp-cell { min-width: 120px; height: 44px; border-radius: var(--radius-sm); font-size: 11.5px; padding: 4px 8px; vertical-align: middle; }
    .cp-free { background: var(--color-surface); border: 1px dashed var(--color-border); color: var(--color-muted); text-align: center; }
    .cp-booked { background: var(--color-deep-forest); color: var(--color-surface); }
    .cp-booked .cp-who { font-weight: 700; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px; }
    .cp-booked .cp-how { color: var(--color-accent); font-size: 10.5px; }
    .cp-booked .cp-how { display: block; }
    .cp-booked button { display: block; margin-top: 2px; border: 0; background: none; color: var(--color-surface); text-decoration: underline; font: inherit; font-size: 10.5px; cursor: pointer; padding: 0; opacity: 0.8; }

    .cp-list-head { display: flex; gap: var(--space-4); align-items: flex-start; justify-content: space-between; margin-bottom: var(--space-3); }
    .cp-list-head .btn { flex-shrink: 0; }
    .cp-add { border: 1px solid var(--color-ink); border-radius: var(--radius-lg); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-3); display: flex; flex-direction: column; gap: 8px; }
    .cp-add label { font-weight: 700; font-size: var(--text-sm); }
    .cp-add-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .cp-add-row select { flex: 1 1 260px; }
    .cp-empty { display: flex; flex-direction: column; gap: 4px; padding: var(--space-5); text-align: center; background: var(--color-cream); border-radius: var(--radius-lg); font-size: var(--text-sm); color: var(--color-muted); }
    .cp-empty strong { color: var(--color-ink); }
    .cp-sites { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--space-3); }
    .cp-site-card {
      display: flex; flex-direction: column; gap: 6px; text-align: left; font: inherit; color: inherit; cursor: pointer;
      padding: var(--space-4); border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); background: var(--color-surface);
      transition: border-color .12s, box-shadow .12s;
    }
    .cp-site-card:hover { border-color: var(--color-ink); box-shadow: var(--shadow-sm); }
    .cp-site-card:focus-visible { outline: 2px solid var(--color-ink); outline-offset: 2px; }
    .cp-site-top { display: flex; gap: 8px; align-items: flex-start; justify-content: space-between; }
    .cp-site-sum { font-size: var(--text-sm); color: var(--color-muted); }
    .cp-site-cta { margin-top: auto; padding-top: 6px; font-size: var(--text-sm); font-weight: 700; }

    .cp-back { border: 0; background: none; padding: 0; font: inherit; font-size: var(--text-sm); color: var(--color-muted); cursor: pointer; align-self: flex-start; }
    .cp-ed-title { display: flex; align-items: center; gap: var(--space-3); margin: var(--space-2) 0 var(--space-3); }
    .cp-ed-title h3 { font-family: var(--font-display); font-size: var(--text-xl); }
    .cp-step { display: flex; align-items: center; gap: 10px; margin-bottom: var(--space-3); }
    .cp-step > span:first-child {
      width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
      background: var(--color-deep-forest); color: var(--color-accent); font-size: 12px; font-weight: 800; font-family: var(--font-display);
    }
    .cp-link { margin-left: auto; border: 0; background: none; padding: 0; font: inherit; font-size: var(--text-xs); font-weight: 700; text-decoration: underline; cursor: pointer; color: var(--color-ink); }
    .cp-fine { font-size: var(--text-xs); color: var(--color-muted); }
    .cp-toggle { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
    .cp-hours { display: grid; grid-template-columns: 110px auto 1fr; gap: 6px 10px; align-items: center; font-size: var(--text-sm); }
    .cp-hours select, .cp-add select { padding: 5px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font: inherit; font-size: var(--text-sm); background: var(--color-surface); color: var(--color-ink); }
    .cp-court { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) 70px 70px 80px 32px; gap: 8px; align-items: center; font-size: var(--text-sm); padding: 4px 0; }
    .cp-chk { justify-self: center; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
    .cp-chk input { width: 16px; height: 16px; }
    .cp-chk span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .cp-court-head { font-size: 11px; font-weight: 700; color: var(--color-muted); padding-bottom: 0; }
    .cp-court-head span:nth-child(n+3) { text-align: center; }
    .cp-court-off input[type=text] { color: var(--color-muted); text-decoration: line-through; }
    .cp-court input[type=text], .cp-court select, .cp-rate input {
      padding: 7px 9px; border: 1px solid var(--color-border); border-radius: var(--radius-sm);
      font: inherit; font-size: var(--text-sm); background: var(--color-surface); color: var(--color-ink); min-width: 0;
    }
    .cp-remove { width: 30px; height: 30px; border-radius: 50%; border: 0; background: transparent; color: var(--color-muted); cursor: pointer; font-size: 13px; }
    .cp-remove:hover { background: rgba(193, 68, 14, 0.1); color: var(--color-error); }
    .cp-add-court { margin-top: var(--space-3); }
    @media (max-width: 720px) {
      .cp-court { grid-template-columns: repeat(3, 1fr) 32px; padding: 10px 0; border-bottom: 1px solid var(--color-border-light); }
      .cp-court input[type=text] { grid-column: 1 / 4; }
      .cp-court select { grid-column: 1 / 4; grid-row: 2; }
      .cp-court .cp-remove { grid-column: 4; grid-row: 1; }
      .cp-chk { justify-self: start; grid-row: 3; font-size: var(--text-xs); }
      .cp-chk span { position: static; width: auto; height: auto; clip: auto; }
      .cp-court-head { display: none; }
      .cp-hours { grid-template-columns: 90px 1fr; }
      .cp-hours > span:nth-child(3n) { grid-column: 1 / 3; padding-bottom: 6px; }
      .cp-savebar { flex-wrap: wrap; }
      .cp-savebar-state { flex-basis: 100%; }
    }
    .cp-rate { display: flex; align-items: center; gap: 8px; font-size: var(--text-sm); }
    .cp-rate input { width: 130px; }
    .cp-danger { align-self: flex-start; border: 0; background: none; padding: 0; margin: var(--space-2) 0 var(--space-4); font: inherit; font-size: var(--text-xs); color: var(--color-error); text-decoration: underline; cursor: pointer; }
    .cp-savebar {
      position: sticky; bottom: calc(var(--sticky-bottom) + 8px); z-index: 5; display: flex; align-items: center; gap: var(--space-2);
      padding: 12px var(--space-4); margin: 0 calc(-1 * var(--space-2));
      background: var(--color-surface); border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); box-shadow: var(--shadow-lg);
    }
    .cp-savebar-state { flex: 1; font-size: var(--text-sm); color: var(--color-muted); display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
    .cp-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-warning); flex-shrink: 0; }
    .cp-err { color: var(--color-error); font-weight: 600; }
    .cp-ok { color: var(--color-positive); font-weight: 600; }
    .cp-badge-ok { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: rgba(30,158,100,.12); color: var(--color-positive); }
    .cp-missing { margin: 6px 0 0; font-size: var(--text-xs); color: var(--color-warning); font-weight: 600; }
    .cp-badge-warn { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: var(--color-cream); color: var(--color-muted); }
    @media (max-width: 768px) {
      .cp-savebar { position: fixed; left: 12px; right: 12px; margin: 0; z-index: 40; }
      .cp-ed-pad { height: 96px; }
      .cp-list-head { flex-direction: column-reverse; align-items: stretch; }
      .cp-list-head .btn { justify-content: center; }
    }
  `],
  template: `
    <div class="panel">
      <div class="cp-sub">
        <button class="admin-chip" [class.active]="sub() === 'planning'" (click)="sub.set('planning')">Planning</button>
        <button class="admin-chip" [class.active]="sub() === 'sites'" (click)="sub.set('sites')">Sites et terrains</button>
        <button class="admin-chip" [class.active]="sub() === 'reglages'" (click)="sub.set('reglages')">Réglages</button>
      </div>

      @if (msg() && !(sub() === 'sites' && editor())) { <p class="form-msg" [class.err]="!ok()" [class.ok]="ok()">{{ msg() }}</p> }

      <!-- ═══ PLANNING ═══ -->
      @if (sub() === 'planning') {
        @if (federalSites().length === 0) {
          <p class="panel-empty">Aucun site FIT configuré. Commence par « Sites et terrains ».</p>
        } @else {
          <div class="admin-toolbar">
            <select class="cp-toolbar-select" [ngModel]="planSite()" (ngModelChange)="planSite.set($event); loadPlanning()">
              @for (s of federalSites(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
            </select>
            <button class="btn btn-ghost btn-sm" (click)="shiftDay(-1)" aria-label="Jour précédent">←</button>
            <input class="cp-date" type="date" [ngModel]="planDay()" (ngModelChange)="planDay.set($event); loadPlanning()" />
            <button class="btn btn-ghost btn-sm" (click)="shiftDay(1)" aria-label="Jour suivant">→</button>
            <button class="btn btn-ghost btn-sm" (click)="planDay.set(today()); loadPlanning()">Aujourd'hui</button>
          </div>

          @if (planning(); as p) {
            <p class="panel-hint">{{ longDay(p.date) }}</p>
            <div class="cp-kpis">
              <div class="cp-kpi"><strong>{{ p.stats.booked }}</strong><span>créneaux réservés</span></div>
              <div class="cp-kpi"><strong>{{ occupancy(p) }} %</strong><span>taux d'occupation</span></div>
              <div class="cp-kpi"><strong>{{ price(p.stats.revenue) }}</strong><span>encaissé (simulé)</span></div>
              <div class="cp-kpi"><strong>{{ p.stats.cancelled }}</strong><span>annulations</span></div>
            </div>
            @if (p.hours.length === 0) {
              <p class="panel-empty">Site fermé ce jour-là.</p>
            } @else {
              <div class="cp-grid-wrap">
                <table class="cp-grid">
                  <thead><tr><th class="cp-h"></th>@for (c of p.courts; track c.id) { <th>{{ c.name }}{{ c.active ? '' : ' (inactif)' }}</th> }</tr></thead>
                  <tbody>
                    @for (h of p.hours; track h; let i = $index) {
                      <tr>
                        <th class="cp-h">{{ hour(h) }}</th>
                        @for (c of p.courts; track c.id) {
                          @if (c.slots[i].booking; as b) {
                            <td class="cp-cell cp-booked" [title]="b.user.email + (b.user.phone ? ' · ' + b.user.phone : '')">
                              <span class="cp-who">{{ b.user.name }}</span>
                              <span class="cp-how">{{ b.paidWith === 'credit' ? 'crédit' : price(b.amount) }}</span>
                              @if (b.state === 'upcoming') {
                                <button (click)="cancelBooking(c.slots[i])">annuler</button>
                              }
                            </td>
                          } @else {
                            <td class="cp-cell cp-free">libre</td>
                          }
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <p class="panel-hint">Annuler une réservation ici attribue toujours un crédit d'1 heure au joueur, qui est notifié.</p>
            }
          } @else if (planLoading()) {
            <p class="panel-loading">Chargement…</p>
          }
        }
      }

      <!-- ═══ SITES & TERRAINS ═══ -->
      @if (sub() === 'sites') {
        @if (sitesLoading()) {
          <p class="panel-loading">Chargement…</p>
        } @else if (!editor()) {
          <!-- Liste des sites FIT -->
          <div class="cp-list-head">
            <p class="panel-hint" style="margin:0">
              Les sites FIT sont les seuls dont les terrains se réservent. Un site devient réservable dès qu'il a
              un tarif, au moins un jour d'ouverture et au moins un terrain actif.
            </p>
            @if (!adding()) {
              <button class="btn btn-primary btn-sm" [disabled]="candidateClubs().length === 0" (click)="startAdd()">Ajouter un site FIT</button>
            }
          </div>

          @if (adding()) {
            <div class="cp-add">
              <label for="cp-add-club">Quel club devient un site FIT ?</label>
              <div class="cp-add-row">
                <select id="cp-add-club" [(ngModel)]="addClubId">
                  <option [ngValue]="null" disabled>Choisir un club…</option>
                  @for (c of candidateClubs(); track c.id) { <option [ngValue]="c.id">{{ c.name }}{{ c.location ? ' — ' + c.location : '' }}</option> }
                </select>
                <button class="btn btn-primary btn-sm" [disabled]="!addClubId" (click)="confirmAdd()">Continuer</button>
                <button class="btn btn-ghost btn-sm" (click)="adding.set(false)">Annuler</button>
              </div>
              <p class="cp-fine">Rien n'est publié tant que tu n'as pas enregistré le site à l'étape suivante.</p>
            </div>
          }

          @if (federalSites().length === 0 && !adding()) {
            <div class="cp-empty">
              <strong>Aucun site FIT pour l'instant</strong>
              <span>Ajoute un premier site pour ouvrir ses terrains à la réservation.</span>
            </div>
          }

          <div class="cp-sites">
            @for (s of federalSites(); track s.id) {
              <button type="button" class="cp-site-card" (click)="openEditor(s)">
                <span class="cp-site-top">
                  <strong>{{ s.name }}</strong>
                  <span [class]="s.bookable ? 'cp-badge-ok' : 'cp-badge-warn'">{{ s.bookable ? 'Réservable' : 'À compléter' }}</span>
                </span>
                <span class="cp-site-sum">{{ summary(s) }}</span>
                @if (!s.bookable) { <span class="cp-missing">Il manque : {{ missing(s).join(' · ') }}</span> }
                <span class="cp-site-cta">Configurer →</span>
              </button>
            }
          </div>
        } @else {
          @if (editor(); as ed) {
          <!-- Éditeur d'un site : tout s'enregistre avec un seul bouton -->
          <button class="cp-back" (click)="closeEditor()">← Sites FIT</button>
          <div class="cp-ed-title">
            <h3>{{ ed.name }}</h3>
            @if (ed.isNew) { <span class="cp-badge-warn">Nouveau site</span> }
            @else { <span [class]="ed.bookable ? 'cp-badge-ok' : 'cp-badge-warn'">{{ ed.bookable ? 'Réservable' : 'À compléter' }}</span> }
          </div>

          <section class="admin-section">
            <div class="cp-step"><span>1</span><strong>Tarif</strong></div>
            <div class="cp-rate">
              <input type="number" min="0" step="500" [(ngModel)]="ed.rate" placeholder="ex. 5000" aria-label="Tarif horaire" />
              <span>FCFA l'heure, même tarif pour tous</span>
            </div>
          </section>

          <section class="admin-section">
            <div class="cp-step"><span>2</span><strong>Horaires d'ouverture</strong>
              <button class="cp-link" (click)="copyMonday(ed)">Appliquer le lundi à toute la semaine</button>
            </div>
            <div class="cp-hours">
              @for (r of ed.hours; track r.key) {
                <span>{{ r.label }}</span>
                <label class="cp-toggle"><input type="checkbox" [(ngModel)]="r.open" /> Ouvert</label>
                @if (r.open) {
                  <span>
                    <select [(ngModel)]="r.from" [attr.aria-label]="r.label + ' ouverture'">@for (h of hourOptions; track h) { <option [ngValue]="h">{{ h }}h</option> }</select>
                    →
                    <select [(ngModel)]="r.to" [attr.aria-label]="r.label + ' fermeture'">@for (h of hourOptions; track h) { <option [ngValue]="h + 1">{{ h + 1 }}h</option> }</select>
                    <span class="cp-fine"> {{ r.to > r.from ? r.to - r.from : 0 }} créneaux</span>
                  </span>
                } @else { <span class="cp-fine">Fermé</span> }
              }
            </div>
          </section>

          <section class="admin-section">
            <div class="cp-step"><span>3</span><strong>Terrains</strong><span class="cp-fine">{{ ed.courts.length }} terrain{{ ed.courts.length > 1 ? 's' : '' }}</span></div>
            @if (ed.courts.length === 0) {
              <p class="cp-fine">Aucun terrain. Ajoute au moins un terrain pour ouvrir le site à la réservation.</p>
            } @else {
              <div class="cp-court cp-court-head" aria-hidden="true">
                <span>Nom</span><span>Surface</span><span>Couvert</span><span>Éclairé</span><span>Réservable</span><span></span>
              </div>
              @for (c of ed.courts; track c.key) {
                <div class="cp-court" [class.cp-court-off]="!c.active">
                  <input type="text" [(ngModel)]="c.name" maxlength="60" placeholder="Nom du terrain" aria-label="Nom du terrain" [attr.data-key]="c.key" />
                  <select [(ngModel)]="c.surface" aria-label="Surface">
                    <option [ngValue]="null">—</option>
                    @for (o of surfaces; track o.value) { <option [ngValue]="o.value">{{ o.label }}</option> }
                  </select>
                  <label class="cp-chk"><input type="checkbox" [(ngModel)]="c.covered" /><span>Couvert</span></label>
                  <label class="cp-chk"><input type="checkbox" [(ngModel)]="c.lights" /><span>Éclairé</span></label>
                  <label class="cp-chk"><input type="checkbox" [(ngModel)]="c.active" /><span>Réservable</span></label>
                  <button class="cp-remove" (click)="removeCourt(ed, c.key)" [attr.aria-label]="'Retirer ' + (c.name || 'ce terrain')" title="Retirer">✕</button>
                </div>
              }
            }
            <button class="btn btn-outline btn-sm cp-add-court" (click)="addCourt(ed)">+ Ajouter un terrain</button>
          </section>

          @if (!ed.isNew) {
            <button class="cp-danger" [disabled]="busy()" (click)="removeFederal(ed)">Retirer {{ ed.name }} des sites FIT</button>
          }

          <div class="cp-ed-pad" aria-hidden="true"></div>
          <div class="cp-savebar">
            <span class="cp-savebar-state">
              @if (msg() && (!ok() || !dirty())) { <span [class.cp-err]="!ok()" [class.cp-ok]="ok()">{{ msg() }}</span> }
              @else if (dirty()) { <span class="cp-dot"></span> Modifications non enregistrées }
              @else { Tout est enregistré }
            </span>
            <button class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="closeEditor()">{{ dirty() ? 'Annuler' : 'Fermer' }}</button>
            <button class="btn btn-primary btn-sm" [disabled]="busy() || (!dirty() && !ed.isNew)" (click)="saveEditor(ed)">
              {{ busy() ? 'Enregistrement…' : 'Enregistrer le site' }}
            </button>
          </div>
          }
        }
      }

      <!-- ═══ RÉGLAGES ═══ -->
      @if (sub() === 'reglages') {
        @if (settingsDraft(); as st) {
          <div class="admin-section">
            <strong>Règles de réservation (tous les sites)</strong>
            <div class="field-row">
              <label>Réservable jusqu'à (jours à l'avance)</label>
              <input type="number" min="1" max="90" [(ngModel)]="st.maxAdvanceDays" />
              <label>Réservations à venir max par joueur</label>
              <input type="number" min="1" max="50" [(ngModel)]="st.maxUpcomingPerUser" />
              <label>Annulation donnant un crédit (heures avant)</label>
              <input type="number" min="0" max="168" [(ngModel)]="st.creditCancelHours" />
            </div>
            <p class="panel-hint">
              Une annulation au moins {{ st.creditCancelHours }} h avant donne 1 crédit d'1 heure (sans expiration, pas de remboursement).
              En dessous, le créneau est perdu. Une absence sans annulation est perdue.
            </p>
            <div class="row-actions">
              <button class="btn btn-primary btn-sm" [disabled]="busy()" (click)="saveSettings(st)">Enregistrer</button>
            </div>
          </div>
        } @else {
          <p class="panel-loading">Chargement…</p>
        }
      }
    </div>
  `,
})
export class CourtsPanelComponent implements OnInit {
  private readonly svc = inject(CourtsService);

  readonly sub = signal<Sub>('planning');
  readonly busy = signal(false);
  readonly msg = signal('');
  readonly ok = signal(false);

  readonly sites = signal<AdminSite[]>([]);
  readonly sitesLoading = signal(true);
  readonly editor = signal<SiteDraft | null>(null);
  private editorSnapshot = '';
  readonly adding = signal(false);
  addClubId: string | null = null;
  private keySeq = 0;
  readonly federalSites = computed(() => this.sites().filter((s) => s.isFederal));
  /** Clubs actifs pas encore FIT, proposés dans « Ajouter un site FIT ». */
  readonly candidateClubs = computed(() => this.sites().filter((s) => !s.isFederal && s.active && s.slug !== 'autre'));

  readonly surfaces = SURFACES;
  readonly hourOptions = Array.from({ length: 24 }, (_, i) => i);

  readonly planSite = signal<string | null>(null);
  readonly planDay = signal(this.today());
  readonly planning = signal<Planning | null>(null);
  readonly planLoading = signal(false);

  readonly settingsDraft = signal<BookingSettings | null>(null);

  ngOnInit(): void {
    this.loadSites(true);
    this.svc.settings().subscribe({ next: (s) => this.settingsDraft.set({ ...s }) });
  }

  today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private loadSites(initPlanning = false): void {
    this.svc.adminSites().subscribe({
      next: (list) => {
        this.sites.set(list);
        this.sitesLoading.set(false);
        if (initPlanning || !this.planSite()) {
          const first = list.find((s) => s.isFederal);
          if (first) { this.planSite.set(first.id); this.loadPlanning(); }
        }
      },
      error: () => this.sitesLoading.set(false),
    });
  }

  /* ── Planning ── */
  loadPlanning(): void {
    const id = this.planSite();
    if (!id) return;
    this.planLoading.set(true);
    this.svc.planning(id, this.planDay()).subscribe({
      next: (p) => { this.planning.set(p); this.planLoading.set(false); },
      error: (err: HttpErrorResponse) => { this.planLoading.set(false); this.fail(err); },
    });
  }

  shiftDay(n: number): void {
    const d = new Date(this.planDay() + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    this.planDay.set(d.toISOString().slice(0, 10));
    this.loadPlanning();
  }

  cancelBooking(slot: PlanningSlot): void {
    const b = slot.booking;
    if (!b || !confirm(`Annuler la réservation de ${b.user.name} (${this.hour(slot.startsAt)}) ? Un crédit d'1 heure lui sera attribué.`)) return;
    this.svc.adminCancel(b.id).subscribe({
      next: () => { this.done('Réservation annulée — crédit attribué et joueur notifié.'); this.loadPlanning(); },
      error: (err: HttpErrorResponse) => this.fail(err),
    });
  }

  occupancy(p: Planning): number {
    return p.stats.capacity ? Math.round((p.stats.booked / p.stats.capacity) * 100) : 0;
  }

  /* ── Sites ── */
  summary(s: AdminSite): string {
    const open = Object.values(s.courtHours ?? {}).filter(Boolean).length;
    const courts = s.courts.filter((c) => c.active).length;
    return [
      s.courtHourlyRate != null ? `${this.price(s.courtHourlyRate)} / h` : 'Tarif à définir',
      `${courts} terrain${courts > 1 ? 's' : ''} réservable${courts > 1 ? 's' : ''}`,
      open === 7 ? '7 j / 7' : open === 0 ? 'Aucun jour ouvert' : `${open} j / 7`,
    ].join(' · ');
  }

  /** Ce qui empêche un site FIT d'être réservable (même règle que l'API). */
  missing(s: AdminSite): string[] {
    const out: string[] = [];
    if (!s.active) out.push('club désactivé (onglet Clubs)');
    if (s.courtHourlyRate == null) out.push('un tarif');
    if (!Object.values(s.courtHours ?? {}).some(Boolean)) out.push("un jour d'ouverture");
    if (!s.courts.some((c) => c.active)) out.push('un terrain');
    return out;
  }

  startAdd(): void {
    this.addClubId = null;
    this.msg.set('');
    this.adding.set(true);
  }

  confirmAdd(): void {
    const club = this.sites().find((s) => s.id === this.addClubId);
    if (!club) return;
    this.adding.set(false);
    this.openEditor(club, true);
  }

  openEditor(s: AdminSite, isNew = false): void {
    const draft: SiteDraft = {
      clubId: s.id, name: s.name, isNew, bookable: s.bookable,
      rate: s.courtHourlyRate,
      hours: DAYS.map((d) => {
        const h = s.courtHours?.[d.key];
        // Nouveau site : on pré-remplit 7h–22h tous les jours, à ajuster.
        const open = isNew ? true : Boolean(h);
        return { key: d.key, label: d.label, open, from: h ? h[0] : 7, to: h ? h[1] : 22 };
      }),
      courts: s.courts.map((c) => ({
        key: c.id, id: c.id, name: c.name, surface: c.surface ?? null, covered: c.covered, lights: c.lights, active: c.active,
      })),
    };
    this.msg.set('');
    this.editorSnapshot = isNew ? '' : this.serialize(draft);
    this.editor.set(draft);
  }

  /** Vrai si le brouillon diffère de ce qui est enregistré (relu à chaque détection de changement). */
  dirty(): boolean {
    const ed = this.editor();
    return !!ed && (ed.isNew || this.serialize(ed) !== this.editorSnapshot);
  }

  private serialize(d: SiteDraft): string {
    return JSON.stringify([d.rate, d.hours.map((h) => [h.open, h.from, h.to]), d.courts.map((c) => [c.id, c.name, c.surface, c.covered, c.lights, c.active])]);
  }

  closeEditor(): void {
    if (this.dirty() && !this.editor()!.isNew && !confirm('Quitter sans enregistrer les modifications ?')) return;
    this.editor.set(null);
    this.msg.set('');
  }

  copyMonday(ed: SiteDraft): void {
    const m = ed.hours.find((r) => r.key === '1');
    if (!m) return;
    for (const r of ed.hours) { r.open = m.open; r.from = m.from; r.to = m.to; }
  }

  addCourt(ed: SiteDraft): void {
    const key = `new-${++this.keySeq}`;
    ed.courts.push({ key, name: `Court ${ed.courts.length + 1}`, surface: null, covered: false, lights: false, active: true });
    // Focus sur le nom du terrain ajouté, pour le renommer directement.
    setTimeout(() => (document.querySelector(`input[data-key="${key}"]`) as HTMLInputElement | null)?.select());
  }

  removeCourt(ed: SiteDraft, key: string): void {
    const c = ed.courts.find((x) => x.key === key);
    if (c?.id && !confirm(`Retirer « ${c.name} » ? Il sera supprimé à l'enregistrement. S'il a déjà été réservé, décoche plutôt « Réservable ».`)) return;
    ed.courts = ed.courts.filter((x) => x.key !== key);
  }

  saveEditor(ed: SiteDraft): void {
    const bad = ed.hours.find((r) => r.open && r.to <= r.from);
    if (bad) return this.warn(`${bad.label} : l'heure de fermeture doit être après l'ouverture.`);
    const unnamed = ed.courts.find((c) => !c.name.trim());
    if (unnamed) return this.warn('Chaque terrain doit avoir un nom.');
    if (ed.rate != null && ed.rate < 0) return this.warn('Le tarif ne peut pas être négatif.');

    const courtHours: WeekHours = {};
    for (const r of ed.hours) courtHours[r.key] = r.open ? [r.from, r.to] : null;
    this.busy.set(true);
    this.svc.saveSite(ed.clubId, {
      courtHourlyRate: ed.rate ?? null,
      courtHours,
      courts: ed.courts.map((c) => ({
        ...(c.id ? { id: c.id } : {}), name: c.name.trim(), surface: c.surface, covered: c.covered, lights: c.lights, active: c.active,
      })),
    }).subscribe({
      next: (list) => {
        this.sites.set(list);
        const fresh = list.find((x) => x.id === ed.clubId);
        if (fresh) this.openEditor(fresh);
        this.done(fresh && !fresh.bookable
          ? `Enregistré ✓ — pas encore réservable, il manque : ${this.missing(fresh).join(', ')}.`
          : 'Enregistré ✓ — le site est réservable.');
        if (!this.planSite()) this.loadSites(true); else this.loadPlanning();
      },
      error: (err: HttpErrorResponse) => this.fail(err),
    });
  }

  removeFederal(ed: SiteDraft): void {
    if (!confirm(`Retirer ${ed.name} des sites FIT ? Ses terrains ne seront plus réservables (les réservations existantes restent).`)) return;
    this.busy.set(true);
    this.svc.updateSite(ed.clubId, { isFederal: false }).subscribe({
      next: (list) => {
        this.sites.set(list);
        this.editor.set(null);
        this.done(`${ed.name} n'est plus un site FIT.`);
        if (this.planSite() === ed.clubId) { this.planSite.set(null); this.planning.set(null); this.loadSites(true); }
      },
      error: (err: HttpErrorResponse) => this.fail(err),
    });
  }

  private warn(m: string): void { this.ok.set(false); this.msg.set(m); }

  /* ── Réglages ── */
  saveSettings(st: BookingSettings): void {
    this.busy.set(true);
    this.svc.updateSettings(st).subscribe({
      next: (s) => { this.settingsDraft.set({ ...s }); this.done('Réglages enregistrés ✓'); },
      error: (err: HttpErrorResponse) => this.fail(err),
    });
  }

  /* ── Utilitaires ── */
  hour(iso: string): string { return fmtHour.format(new Date(iso)); }
  longDay(day: string): string {
    const s = fmtLong.format(new Date(day + 'T00:00:00Z'));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  price(n: number): string { return `${n.toLocaleString('fr-FR').replace(/ /g, ' ')} F`; }

  private done(m: string): void { this.busy.set(false); this.ok.set(true); this.msg.set(m); }
  private fail(err: HttpErrorResponse): void { this.busy.set(false); this.ok.set(false); this.msg.set(err.error?.error ?? 'Erreur.'); }
}
