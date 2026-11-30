export type NotifType = 'match_request' | 'match_confirmed' | 'match_declined' | 'match_spot_reassigned' | 'quick_match_request' | 'score_to_validate' | 'score_confirmed' | 'score_disputed' | 'score_resolved' | 'badge_unlocked' | 'level_up' | 'level_changed' | 'court_booking_cancelled';

export interface AppNotification {
  id: string;
  type: NotifType;
  payload: {
    requesterName?: string;
    requesterId?: string;
    challengerName?: string;
    challengerId?: string;
    dispoId?: string;
    quickMatchId?: string;
    matchId?: string;
    when?: string;
    playedAt?: string;
    court?: string;
    scoreHost?: string;
    scoreGuest?: string;
    code?: string;
    label?: string;
    fromLevel?: number;
    toLevel?: number;
    site?: string;
    bookingId?: string;
    description?: string;
  };
  readAt: string | null;
  createdAt: string;
}
