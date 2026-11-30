import { Router } from 'express';
import { authenticate, requireAdmin } from '../../middleware/passport.js';
import {
  availabilityQuerySchema, bookSlotsSchema, courtSchema, planningQuerySchema, saveSiteSchema, settingsSchema, updateCourtSchema, updateSiteSchema,
} from './courts.schema.js';
import {
  listSites, getAvailability, bookSlots, getMyBookings, cancelBooking,
  adminListSites, updateSite, saveSite, createCourt, updateCourt, deleteCourt, adminPlanning, adminCancelBooking, getSettings, updateSettings,
} from './courts.service.js';

const uid = (req: Express.Request) => (req.user as { id: string }).id;

/* ─────────────── Joueur : /api/v1/courts ─────────────── */
export const courtsRouter = Router();
courtsRouter.use(authenticate);

courtsRouter.get('/sites', async (req, res, next) => {
  try { res.json(await listSites(uid(req))); } catch (err) { next(err); }
});

courtsRouter.get('/sites/:slug/availability', async (req, res, next) => {
  try {
    const { date } = availabilityQuerySchema.parse(req.query);
    res.json(await getAvailability(req.params.slug, date, uid(req)));
  } catch (err) { next(err); }
});

courtsRouter.get('/bookings/me', async (req, res, next) => {
  try { res.json(await getMyBookings(uid(req))); } catch (err) { next(err); }
});

courtsRouter.post('/bookings', async (req, res, next) => {
  try { res.status(201).json(await bookSlots(uid(req), bookSlotsSchema.parse(req.body))); } catch (err) { next(err); }
});

courtsRouter.post('/bookings/:id/cancel', async (req, res, next) => {
  try { res.json(await cancelBooking(uid(req), req.params.id)); } catch (err) { next(err); }
});

/* ─────────────── Admin : /api/v1/admin/courts ─────────────── */
export const courtsAdminRouter = Router();
courtsAdminRouter.use(authenticate, requireAdmin);

courtsAdminRouter.get('/sites', async (_req, res, next) => {
  try { res.json(await adminListSites()); } catch (err) { next(err); }
});

courtsAdminRouter.patch('/sites/:clubId', async (req, res, next) => {
  try { res.json(await updateSite(req.params.clubId, updateSiteSchema.parse(req.body))); } catch (err) { next(err); }
});

courtsAdminRouter.put('/sites/:clubId', async (req, res, next) => {
  try { res.json(await saveSite(req.params.clubId, saveSiteSchema.parse(req.body))); } catch (err) { next(err); }
});

courtsAdminRouter.post('/sites/:clubId/courts', async (req, res, next) => {
  try { res.status(201).json(await createCourt(req.params.clubId, courtSchema.parse(req.body))); } catch (err) { next(err); }
});

courtsAdminRouter.patch('/courts/:id', async (req, res, next) => {
  try { res.json(await updateCourt(req.params.id, updateCourtSchema.parse(req.body))); } catch (err) { next(err); }
});

courtsAdminRouter.delete('/courts/:id', async (req, res, next) => {
  try { res.json(await deleteCourt(req.params.id)); } catch (err) { next(err); }
});

courtsAdminRouter.get('/planning', async (req, res, next) => {
  try {
    const { clubId, date } = planningQuerySchema.parse(req.query);
    res.json(await adminPlanning(clubId, date));
  } catch (err) { next(err); }
});

courtsAdminRouter.post('/bookings/:id/cancel', async (req, res, next) => {
  try { res.json(await adminCancelBooking(req.params.id)); } catch (err) { next(err); }
});

courtsAdminRouter.get('/settings', async (_req, res, next) => {
  try { res.json(await getSettings()); } catch (err) { next(err); }
});

courtsAdminRouter.patch('/settings', async (req, res, next) => {
  try { res.json(await updateSettings(settingsSchema.parse(req.body))); } catch (err) { next(err); }
});
