import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

const API = '/api/v1';

// Location de terrains fédéraux (Lot 1, 17/11/2026). Heures en UTC (= heure d'Abidjan).

export type WeekHours = Record<string, [number, number] | null>;

export interface CourtInfo {
  id: string;
  name: string;
  surface: string | null;
  surfaceLabel: string | null;
  covered: boolean;
  lights: boolean;
}

export interface BookingSettings {
  maxAdvanceDays: number;
  maxUpcomingPerUser: number;
  creditCancelHours: number;
}

export interface CourtSite {
  id: string;
  slug: string;
  name: string;
  location: string;
  address: string | null;
  imageUrl: string | null;
  lat: number | null;
  lng: number | null;
  hourlyRate: number;
  hours: WeekHours;
  courts: CourtInfo[];
}

export interface SitesResponse {
  settings: BookingSettings;
  credits: number;
  upcoming: number;
  lastBookableDay: string;
  sites: CourtSite[];
}

export type SlotState = 'free' | 'taken' | 'mine' | 'unavailable';

export interface Availability {
  date: string;
  hourlyRate: number;
  closed: boolean;
  hours: string[];
  courts: (CourtInfo & { slots: { startsAt: string; state: SlotState }[] })[];
}

export type BookingState = 'upcoming' | 'cancelled' | 'played' | 'absent' | 'in_progress';

export interface CourtBooking {
  id: string;
  startsAt: string;
  endsAt: string;
  status: 'confirmed' | 'cancelled';
  state: BookingState;
  amount: number;
  paidWith: 'payment' | 'credit';
  paidAt: string;
  cancelledAt: string | null;
  cancelledBy: 'user' | 'admin' | null;
  creditGiven: boolean;
  court: CourtInfo;
  site: { id: string; slug: string; name: string; location: string; address: string | null; lat: number | null; lng: number | null };
  canCancel: boolean;
  cancelGivesCredit: boolean;
}

export interface MyBookings {
  credits: number;
  settings: BookingSettings;
  upcoming: CourtBooking[];
  past: CourtBooking[];
}

/* ─────────────── Admin ─────────────── */

export interface AdminCourt extends CourtInfo {
  active: boolean;
  sortOrder: number;
}

export interface AdminSite {
  id: string;
  slug: string;
  name: string;
  location: string;
  active: boolean;
  isFederal: boolean;
  courtHourlyRate: number | null;
  courtHours: WeekHours;
  bookable: boolean;
  courts: AdminCourt[];
}

export interface PlanningSlot {
  startsAt: string;
  booking: {
    id: string;
    user: { id: string; name: string; initials: string; avatarUrl: string | null; phone: string | null; email: string };
    paidWith: 'payment' | 'credit';
    amount: number;
    state: BookingState;
    checkedInAt: string | null;
  } | null;
}

export interface Planning {
  date: string;
  site: { id: string; name: string; hourlyRate: number | null };
  hours: string[];
  courts: (AdminCourt & { slots: PlanningSlot[] })[];
  stats: { booked: number; cancelled: number; revenue: number; capacity: number };
}

export interface SaveSitePayload {
  courtHourlyRate: number | null;
  courtHours: WeekHours;
  courts: { id?: string; name: string; surface: string | null; covered: boolean; lights: boolean; active: boolean }[];
}

export type CourtPayload = Partial<Pick<AdminCourt, 'name' | 'surface' | 'covered' | 'lights' | 'active' | 'sortOrder'>>;

@Injectable({ providedIn: 'root' })
export class CourtsService {
  private readonly http = inject(HttpClient);

  sites() {
    return this.http.get<SitesResponse>(`${API}/courts/sites`);
  }
  availability(slug: string, date: string) {
    return this.http.get<Availability>(`${API}/courts/sites/${slug}/availability`, { params: { date } });
  }
  book(slots: { courtId: string; startsAt: string }[], payWith: 'payment' | 'credit') {
    return this.http.post<MyBookings>(`${API}/courts/bookings`, { slots, payWith });
  }
  myBookings() {
    return this.http.get<MyBookings>(`${API}/courts/bookings/me`);
  }
  cancel(id: string) {
    return this.http.post<MyBookings & { creditGranted: boolean }>(`${API}/courts/bookings/${id}/cancel`, {});
  }

  /* Admin */
  adminSites() {
    return this.http.get<AdminSite[]>(`${API}/admin/courts/sites`);
  }
  updateSite(clubId: string, payload: { isFederal?: boolean; courtHourlyRate?: number | null; courtHours?: WeekHours | null }) {
    return this.http.patch<AdminSite[]>(`${API}/admin/courts/sites/${clubId}`, payload);
  }
  /** Enregistre tout le site d'un coup (tarif + horaires + liste complète des terrains). */
  saveSite(clubId: string, payload: SaveSitePayload) {
    return this.http.put<AdminSite[]>(`${API}/admin/courts/sites/${clubId}`, payload);
  }
  createCourt(clubId: string, payload: CourtPayload) {
    return this.http.post<AdminSite[]>(`${API}/admin/courts/sites/${clubId}/courts`, payload);
  }
  updateCourt(id: string, payload: CourtPayload) {
    return this.http.patch<AdminSite[]>(`${API}/admin/courts/courts/${id}`, payload);
  }
  deleteCourt(id: string) {
    return this.http.delete<AdminSite[]>(`${API}/admin/courts/courts/${id}`);
  }
  planning(clubId: string, date: string) {
    return this.http.get<Planning>(`${API}/admin/courts/planning`, { params: { clubId, date } });
  }
  adminCancel(id: string) {
    return this.http.post<{ ok: boolean }>(`${API}/admin/courts/bookings/${id}/cancel`, {});
  }
  settings() {
    return this.http.get<BookingSettings>(`${API}/admin/courts/settings`);
  }
  updateSettings(payload: Partial<BookingSettings>) {
    return this.http.patch<BookingSettings>(`${API}/admin/courts/settings`, payload);
  }
}
