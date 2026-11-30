import { z } from 'zod';
import { SURFACES } from './courts.rules.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ');

/* ─────────────── Joueur ─────────────── */

export const availabilityQuerySchema = z.object({ date: day });

export const bookSlotsSchema = z.object({
  slots: z
    .array(z.object({ courtId: z.string().min(1), startsAt: z.coerce.date() }))
    .min(1, 'Choisis au moins un créneau')
    .max(6, '6 créneaux maximum par réservation'),
  payWith: z.enum(['payment', 'credit']),
});

/* ─────────────── Admin ─────────────── */

const hourPair = z.tuple([z.number().int().min(0).max(23), z.number().int().min(1).max(24)]).nullable();

export const updateSiteSchema = z.object({
  isFederal: z.boolean().optional(),
  courtHourlyRate: z.coerce.number().int().min(0).max(1_000_000).nullable().optional(),
  courtHours: z
    .record(z.enum(['0', '1', '2', '3', '4', '5', '6']), hourPair)
    .refine((h) => Object.values(h).every((v) => v === null || v[0] < v[1]), "L'ouverture doit précéder la fermeture")
    .nullable()
    .optional(),
});

export const courtSchema = z.object({
  name: z.string().trim().min(1).max(60),
  surface: z.enum(SURFACES).nullable().default(null),
  covered: z.boolean().default(false),
  lights: z.boolean().default(false),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});
export const updateCourtSchema = courtSchema.partial();

/** Enregistrement d'un site en une fois : tarif + horaires + liste complète des terrains.
 *  Un terrain sans `id` est créé ; un terrain existant absent de la liste est supprimé. */
export const saveSiteSchema = z.object({
  courtHourlyRate: z.coerce.number().int().min(0).max(1_000_000).nullable(),
  courtHours: updateSiteSchema.shape.courtHours.unwrap().unwrap(),
  courts: z
    .array(courtSchema.omit({ sortOrder: true }).extend({ id: z.string().min(1).optional() }))
    .max(50),
});

export const settingsSchema = z.object({
  maxAdvanceDays: z.coerce.number().int().min(1).max(90).optional(),
  maxUpcomingPerUser: z.coerce.number().int().min(1).max(50).optional(),
  creditCancelHours: z.coerce.number().int().min(0).max(168).optional(),
});

export const planningQuerySchema = z.object({ date: day, clubId: z.string().min(1) });

export type BookSlotsDto = z.infer<typeof bookSlotsSchema>;
export type UpdateSiteDto = z.infer<typeof updateSiteSchema>;
export type SaveSiteDto = z.infer<typeof saveSiteSchema>;
export type CourtDto = z.infer<typeof courtSchema>;
export type UpdateCourtDto = z.infer<typeof updateCourtSchema>;
export type SettingsDto = z.infer<typeof settingsSchema>;
