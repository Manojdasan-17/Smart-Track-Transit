import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { TransitStore } from './server/transitService';
import type { Bus, BusRoute, ServiceAlert, Stop } from './src/types/transit';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral in-memory session store (no hardcoded secrets, no localStorage tokens)
interface SessionData {
  token: string;
  role: 'admin' | 'driver';
  name: string;
  driverId?: string;
  employeeCode?: string;
  assignedBusId?: string | null;
  expiresAt: number;
}

const sessions = new Map<string, SessionData>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function createSession(data: Omit<SessionData, 'token' | 'expiresAt'>): SessionData {
  const token = crypto.randomBytes(32).toString('hex');
  const session: SessionData = {
    ...data,
    token,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return session;
}

function getSessionFromReq(req: Request): SessionData | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (sess.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return sess;
}

function requireRole(role: 'admin' | 'driver') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const sess = getSessionFromReq(req);
    if (!sess) {
      res.status(401).json({ error: 'Please sign in to perform this action.' });
      return;
    }
    if (role === 'driver' && (sess.role === 'driver' || sess.role === 'admin')) {
      (req as Request & { session?: SessionData }).session = sess;
      next();
      return;
    }
    if (sess.role !== role) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    (req as Request & { session?: SessionData }).session = sess;
    next();
  };
}

function cleanString(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

async function main() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  const store = new TransitStore();
  await store.init();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  function broadcast(type: string, payload: unknown): void {
    const msg = JSON.stringify({ type, payload, serverTime: Date.now() });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'transit:snapshot',
        payload: store.getSnapshot(),
        serverTime: Date.now(),
      }),
    );
  });

  // Periodic server-side tick advancing live auto-tracked buses every 4 seconds
  const tickInterval = setInterval(() => {
    const updatedTrips = store.tickActiveTrips();
    if (updatedTrips.length > 0) {
      broadcast('trips:updated', updatedTrips);
    }
  }, 4000);

  server.on('close', () => clearInterval(tickInterval));

  // --- Public Passenger APIs ---
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      database: store.getDatabaseStatus(),
      serverTime: Date.now(),
    });
  });

  app.get('/api/snapshot', (_req, res) => {
    res.json(store.getSnapshot());
  });

  app.get('/api/stops', (_req, res) => {
    res.json(store.getSnapshot().stops);
  });

  app.get('/api/routes', (_req, res) => {
    res.json(store.getSnapshot().routes);
  });

  app.get('/api/alerts', (_req, res) => {
    const alerts = store.getSnapshot().alerts.filter((a) => a.active);
    res.json(alerts);
  });

  app.get('/api/search', (req, res) => {
    const from = cleanString(req.query.from, 64);
    const to = cleanString(req.query.to, 64);
    if (!from || !to) {
      res.status(400).json({ error: 'Please select both a starting stop and destination.' });
      return;
    }
    if (from === to) {
      res.status(400).json({ error: 'Starting stop and destination must be different.' });
      return;
    }
    const results = store.searchBuses(from, to);
    res.json({ results, serverTime: Date.now() });
  });

  app.get('/api/nearby', (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radius = Math.min(80, Math.max(2, Number(req.query.radius) || 35));
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Valid latitude and longitude are required.' });
      return;
    }
    const buses = store.getNearbyBuses(lat, lng, radius);
    res.json({ buses, serverTime: Date.now() });
  });

  app.get('/api/trips/:tripId', (req, res) => {
    const tripId = cleanString(req.params.tripId, 80);
    const detail = store.getTripDetail(tripId);
    if (!detail) {
      res.status(404).json({ error: 'Bus service not found.' });
      return;
    }
    res.json({ ...detail, serverTime: Date.now() });
  });

  const isDemoLoginEnabled = () => process.env.ALLOW_DEMO_LOGIN !== 'false';
  const isDemoAdminEnabled = () => isDemoLoginEnabled() && !store.isUsingEnvAdminPasscode();

  // --- Auth APIs ---
  app.get('/api/auth/status', (req, res) => {
    const sess = getSessionFromReq(req);
    res.json({
      adminConfigured: store.isAdminConfigured(),
      usingEnvAdminPasscode: store.isUsingEnvAdminPasscode(),
      demoLoginEnabled: isDemoLoginEnabled(),
      demoAdminEnabled: isDemoAdminEnabled(),
      currentUser: sess
        ? {
            role: sess.role,
            name: sess.name,
            driverId: sess.driverId,
            employeeCode: sess.employeeCode,
            assignedBusId: sess.assignedBusId,
          }
        : null,
    });
  });

  app.post('/api/auth/demo/driver', (_req, res) => {
    if (!isDemoLoginEnabled()) {
      res.status(403).json({ error: 'Demo login is disabled.' });
      return;
    }
    const drivers = store.getSnapshot().drivers.filter((d) => d.active);
    const demoDriver = drivers.find((d) => d.assignedBusId) ?? drivers[0];
    if (!demoDriver) {
      res.status(404).json({ error: 'No active driver profile is available for demo sign-in.' });
      return;
    }
    const sess = createSession({
      role: 'driver',
      name: `${demoDriver.name} (Demo)`,
      driverId: demoDriver.id,
      employeeCode: demoDriver.employeeCode,
      assignedBusId: demoDriver.assignedBusId,
    });
    res.json({
      token: sess.token,
      user: {
        role: sess.role,
        name: sess.name,
        driverId: sess.driverId,
        employeeCode: sess.employeeCode,
        assignedBusId: sess.assignedBusId,
        isDemo: true,
      },
    });
  });

  app.post('/api/auth/demo/admin', (_req, res) => {
    if (!isDemoAdminEnabled()) {
      res.status(403).json({ error: 'Demo admin login is disabled when an admin passcode is configured.' });
      return;
    }
    const sess = createSession({
      role: 'admin',
      name: 'Demo Administrator',
    });
    res.json({
      token: sess.token,
      user: {
        role: sess.role,
        name: sess.name,
        isDemo: true,
      },
    });
  });

  app.post('/api/auth/admin/setup', (req, res) => {
    const password = cleanString(req.body?.password, 128);
    if (password.length < 6) {
      res.status(400).json({ error: 'Please choose a password with at least 6 characters.' });
      return;
    }
    if (store.isAdminConfigured()) {
      res.status(409).json({ error: 'Admin password is already configured. Please sign in.' });
      return;
    }
    const claimed = store.claimAdminPassword(password);
    if (!claimed) {
      res.status(409).json({ error: 'Admin password is already configured.' });
      return;
    }
    const sess = createSession({ role: 'admin', name: 'Transit Administrator' });
    res.status(201).json({
      token: sess.token,
      user: { role: sess.role, name: sess.name },
    });
  });

  app.post('/api/auth/admin/login', (req, res) => {
    const password = cleanString(req.body?.password, 128);
    if (!password) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }
    if (!store.isAdminConfigured()) {
      res.status(400).json({ error: 'Admin password has not been set up yet.' });
      return;
    }
    if (!store.verifyAdminPassword(password)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }
    const sess = createSession({ role: 'admin', name: 'Transit Administrator' });
    res.json({
      token: sess.token,
      user: { role: sess.role, name: sess.name },
    });
  });

  app.post('/api/auth/driver/setup', (req, res) => {
    const driverId = cleanString(req.body?.driverId, 64);
    const passcode = cleanString(req.body?.passcode, 64);
    if (!driverId || passcode.length < 4) {
      res.status(400).json({ error: 'Select a driver and choose a PIN/passcode of at least 4 characters.' });
      return;
    }
    const driver = store.findDriverById(driverId);
    if (!driver || !driver.active) {
      res.status(404).json({ error: 'Driver profile not found.' });
      return;
    }
    if (store.driverHasPasscode(driverId)) {
      res.status(409).json({ error: 'This driver already has a passcode. Please sign in.' });
      return;
    }
    store.setDriverPasscode(driverId, passcode);
    const sess = createSession({
      role: 'driver',
      name: driver.name,
      driverId: driver.id,
      employeeCode: driver.employeeCode,
      assignedBusId: driver.assignedBusId,
    });
    res.status(201).json({
      token: sess.token,
      user: {
        role: sess.role,
        name: sess.name,
        driverId: sess.driverId,
        employeeCode: sess.employeeCode,
        assignedBusId: sess.assignedBusId,
      },
    });
  });

  app.post('/api/auth/driver/login', (req, res) => {
    const driverId = cleanString(req.body?.driverId, 64);
    const passcode = cleanString(req.body?.passcode, 64);
    if (!driverId || !passcode) {
      res.status(400).json({ error: 'Please select your profile and enter your passcode.' });
      return;
    }
    const driver = store.verifyDriverPasscode(driverId, passcode);
    if (!driver) {
      res.status(401).json({ error: 'Invalid driver passcode.' });
      return;
    }
    const sess = createSession({
      role: 'driver',
      name: driver.name,
      driverId: driver.id,
      employeeCode: driver.employeeCode,
      assignedBusId: driver.assignedBusId,
    });
    res.json({
      token: sess.token,
      user: {
        role: sess.role,
        name: sess.name,
        driverId: sess.driverId,
        employeeCode: sess.employeeCode,
        assignedBusId: sess.assignedBusId,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const sess = getSessionFromReq(req);
    if (sess) sessions.delete(sess.token);
    res.json({ ok: true });
  });

  // --- Driver Protected APIs ---
  app.post('/api/driver/trip/start', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    const autoAdvance = Boolean(req.body?.autoAdvance);
    if (!busId) {
      res.status(400).json({ error: 'No bus assigned to start trip.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only control your assigned bus.' });
      return;
    }
    const trip = store.startDriverTrip(sess.driverId || 'admin', busId, { autoAdvance });
    if (!trip) {
      res.status(404).json({ error: 'Assigned bus or route not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ trip });
  });

  app.post('/api/driver/trip/end', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    if (!busId) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only control your assigned bus.' });
      return;
    }
    const trip = store.endDriverTrip(busId);
    if (!trip) {
      res.status(404).json({ error: 'No active trip found for this bus.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ trip });
  });

  app.post('/api/driver/location', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const speedKmh = req.body?.speedKmh !== undefined ? Number(req.body.speedKmh) : undefined;
    const delayMinutes = req.body?.delayMinutes !== undefined ? Number(req.body.delayMinutes) : undefined;

    if (!busId || !isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Valid bus ID and GPS coordinates are required.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only update your assigned bus.' });
      return;
    }
    const trip = store.updateDriverLocation(busId, lat, lng, speedKmh, delayMinutes);
    if (!trip) {
      res.status(404).json({ error: 'Start a trip first before sharing location.' });
      return;
    }
    broadcast('trips:updated', [trip]);
    res.json({ trip });
  });

  app.post('/api/driver/advance-stop', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    if (!busId) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only update your assigned bus.' });
      return;
    }
    const trip = store.advanceDriverStop(busId);
    if (!trip) {
      res.status(404).json({ error: 'No active trip found for this bus.' });
      return;
    }
    broadcast('trips:updated', [trip]);
    res.json({ trip });
  });

  app.post('/api/driver/detect-route', requireRole('driver'), (req, res) => {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Valid GPS coordinates are required to detect a route.' });
      return;
    }
    const detection = store.detectRouteFromCoords(lat, lng);
    res.json(detection);
  });

  app.post('/api/driver/trip/set-route', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    const routeId = cleanString(req.body?.routeId, 64);
    if (!busId || !routeId) {
      res.status(400).json({ error: 'Bus ID and route ID are required.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only update your assigned bus.' });
      return;
    }
    const hasCoords = req.body?.lat !== undefined && req.body?.lng !== undefined;
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const coords = hasCoords && isValidCoord(lat, lng) ? { lat, lng } : undefined;
    const result = store.setDriverRoute(busId, routeId, coords);
    if (!result) {
      res.status(404).json({ error: 'Bus or route not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json(result);
  });

  app.patch('/api/driver/trip/auto-mode', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    const autoAdvance = Boolean(req.body?.autoAdvance);
    if (!busId) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only update your assigned bus.' });
      return;
    }
    const trip = store.setDriverAutoMode(busId, autoAdvance);
    if (!trip) {
      res.status(404).json({ error: 'Start a trip first to enable automatic stop updates.' });
      return;
    }
    broadcast('trips:updated', [trip]);
    res.json({ trip });
  });

  app.patch('/api/driver/trip/delay', requireRole('driver'), (req, res) => {
    const sess = (req as Request & { session?: SessionData }).session!;
    const busId = cleanString(req.body?.busId || sess.assignedBusId, 64);
    const delayMinutes = Number(req.body?.delayMinutes);
    if (!busId || !Number.isFinite(delayMinutes)) {
      res.status(400).json({ error: 'Valid bus ID and delay minutes are required.' });
      return;
    }
    if (sess.role === 'driver' && sess.assignedBusId && sess.assignedBusId !== busId) {
      res.status(403).json({ error: 'You can only update your assigned bus.' });
      return;
    }
    const trip = store.setDriverTripDelay(busId, delayMinutes);
    if (!trip) {
      res.status(404).json({ error: 'Start a trip first to update delay status.' });
      return;
    }
    broadcast('trips:updated', [trip]);
    res.json({ trip });
  });

  // --- Admin Protected APIs ---
  app.get('/api/admin/analytics', requireRole('admin'), (_req, res) => {
    res.json(store.getAnalytics());
  });

  const handleSaveStop = (req: Request, res: Response, forcedId?: string) => {
    const name = cleanString(req.body?.name, 80);
    const villageCode = cleanString(req.body?.villageCode, 10).toUpperCase();
    const district = cleanString(req.body?.district || 'Tiruchirappalli', 60);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const landmark = cleanString(req.body?.landmark || '', 100);
    const id = forcedId || cleanString(req.body?.id || `stop-${Date.now()}`, 64);

    if (!name || !villageCode || !isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Valid village/stop name, code, and GPS coordinates are required.' });
      return;
    }
    const stop: Stop = { id, name, villageCode, district, lat, lng, landmark };
    store.upsertStop(stop);
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ stop });
  };

  app.post('/api/admin/stops', requireRole('admin'), (req, res) => handleSaveStop(req, res));
  app.put('/api/admin/stops/:id', requireRole('admin'), (req, res) =>
    handleSaveStop(req, res, cleanString(req.params.id, 64)),
  );

  app.delete('/api/admin/stops/:id', requireRole('admin'), (req, res) => {
    const result = store.deleteStop(cleanString(req.params.id, 64));
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Stop cannot be deleted.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ ok: true });
  });

  const handleSaveRoute = (req: Request, res: Response, forcedId?: string) => {
    const id = forcedId || cleanString(req.body?.id || `route-${Date.now()}`, 64);
    const routeNumber = cleanString(req.body?.routeNumber, 16);
    const name = cleanString(req.body?.name, 100);
    const rawStops = Array.isArray(req.body?.stops) ? req.body.stops : [];
    const allowedTypes = ['Town', 'Rural Express', 'Ordinary', 'Limited Stop'] as const;
    const busType = allowedTypes.includes(req.body?.busType) ? req.body.busType : 'Rural Express';

    if (!routeNumber || !name || rawStops.length < 2) {
      res.status(400).json({ error: 'Route number, name, and at least 2 stops are required.' });
      return;
    }

    const stops = rawStops.map((s: Record<string, unknown>, idx: number) => ({
      stopId: cleanString(s.stopId, 64),
      order: idx,
      distanceFromStartKm: Number(s.distanceFromStartKm) || 0,
      scheduledOffsetMin: Number(s.scheduledOffsetMin) || 0,
    }));

    const routeDraft: BusRoute = {
      id,
      routeNumber,
      name,
      originStopId: stops[0].stopId,
      destinationStopId: stops[stops.length - 1].stopId,
      stops,
      totalDistanceKm: Number(req.body?.totalDistanceKm) || 0,
      estimatedDurationMin: Number(req.body?.estimatedDurationMin) || 0,
      frequencyMin: Math.max(5, Math.min(240, Number(req.body?.frequencyMin) || 30)),
      firstDeparture: cleanString(req.body?.firstDeparture || '06:00', 8),
      lastDeparture: cleanString(req.body?.lastDeparture || '21:00', 8),
      busType,
      popular: Boolean(req.body?.popular),
      fareBaseInr: Math.max(5, Math.min(300, Number(req.body?.fareBaseInr) || 10)),
      active: req.body?.active !== false,
    };

    const route = store.upsertRoute(routeDraft);
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ route });
  };

  app.post('/api/admin/routes', requireRole('admin'), (req, res) => handleSaveRoute(req, res));
  app.put('/api/admin/routes/:id', requireRole('admin'), (req, res) =>
    handleSaveRoute(req, res, cleanString(req.params.id, 64)),
  );

  app.delete('/api/admin/routes/:id', requireRole('admin'), (req, res) => {
    const ok = store.deleteRoute(cleanString(req.params.id, 64));
    if (!ok) {
      res.status(404).json({ error: 'Route not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ ok: true });
  });

  const handleSaveBus = (req: Request, res: Response, forcedId?: string) => {
    const id = forcedId || cleanString(req.body?.id || `bus-${Date.now()}`, 64);
    const registrationNumber = cleanString(req.body?.registrationNumber, 32);
    const serviceName = cleanString(req.body?.serviceName, 80);
    const routeId = cleanString(req.body?.routeId, 64);
    const driverId = req.body?.driverId ? cleanString(req.body.driverId, 64) : null;
    const capacity = Math.max(12, Math.min(100, Number(req.body?.capacity) || 50));
    const allowedTypes = ['Town', 'Rural Express', 'Ordinary', 'Limited Stop'] as const;
    const busType = allowedTypes.includes(req.body?.busType) ? req.body.busType : 'Rural Express';
    const allowedStatus = ['active', 'idle', 'maintenance'] as const;
    const status = allowedStatus.includes(req.body?.status) ? req.body.status : 'idle';

    if (!registrationNumber || !serviceName || !routeId) {
      res.status(400).json({ error: 'Registration number, service name, and route are required.' });
      return;
    }
    const bus: Bus = { id, registrationNumber, serviceName, routeId, driverId, capacity, busType, status };
    store.upsertBus(bus);
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ bus });
  };

  app.post('/api/admin/buses', requireRole('admin'), (req, res) => handleSaveBus(req, res));
  app.put('/api/admin/buses/:id', requireRole('admin'), (req, res) =>
    handleSaveBus(req, res, cleanString(req.params.id, 64)),
  );

  app.delete('/api/admin/buses/:id', requireRole('admin'), (req, res) => {
    const ok = store.deleteBus(cleanString(req.params.id, 64));
    if (!ok) {
      res.status(404).json({ error: 'Bus not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ ok: true });
  });

  const handleSaveDriver = (req: Request, res: Response, forcedId?: string) => {
    const id = forcedId || cleanString(req.body?.id || `driver-${Date.now()}`, 64);
    const employeeCode = cleanString(req.body?.employeeCode, 20).toUpperCase();
    const name = cleanString(req.body?.name, 80);
    const phone = cleanString(req.body?.phone, 24);
    const assignedBusId = req.body?.assignedBusId ? cleanString(req.body.assignedBusId, 64) : null;
    const active = req.body?.active !== false;
    const passcode = cleanString(req.body?.passcode || '', 64);

    if (!employeeCode || !name) {
      res.status(400).json({ error: 'Employee code and driver name are required.' });
      return;
    }
    const saved = store.upsertDriver({ id, employeeCode, name, phone, assignedBusId, active, passcode });
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ driver: saved });
  };

  app.post('/api/admin/drivers', requireRole('admin'), (req, res) => handleSaveDriver(req, res));
  app.put('/api/admin/drivers/:id', requireRole('admin'), (req, res) =>
    handleSaveDriver(req, res, cleanString(req.params.id, 64)),
  );

  app.delete('/api/admin/drivers/:id', requireRole('admin'), (req, res) => {
    const ok = store.deleteDriver(cleanString(req.params.id, 64));
    if (!ok) {
      res.status(404).json({ error: 'Driver not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ ok: true });
  });

  app.patch('/api/admin/assignments', requireRole('admin'), (req, res) => {
    const busId = req.body?.busId ? cleanString(req.body.busId, 64) : null;
    const driverId = req.body?.driverId ? cleanString(req.body.driverId, 64) : null;
    if (!busId && !driverId) {
      res.status(400).json({ error: 'Specify a bus or driver to update assignment.' });
      return;
    }
    const result = store.assignBusToDriver(busId, driverId);
    broadcast('transit:snapshot', store.getSnapshot());
    res.json(result);
  });

  const handleSaveTrip = (req: Request, res: Response, forcedId?: string) => {
    const busId = cleanString(req.body?.busId, 64);
    const routeId = cleanString(req.body?.routeId, 64);
    const driverId = req.body?.driverId ? cleanString(req.body.driverId, 64) : null;
    const allowedStatus = ['live', 'scheduled', 'delayed', 'completed'] as const;
    const status = allowedStatus.includes(req.body?.status) ? req.body.status : 'scheduled';
    const departureTime = cleanString(req.body?.departureTime || '08:00', 8);
    const delayMinutes = Number(req.body?.delayMinutes) || 0;
    const routeProgress =
      req.body?.routeProgress !== undefined && req.body?.routeProgress !== ''
        ? Number(req.body.routeProgress)
        : undefined;
    const autoAdvance = req.body?.autoAdvance !== undefined ? Boolean(req.body.autoAdvance) : undefined;
    const speedKmh = req.body?.speedKmh !== undefined ? Number(req.body.speedKmh) : undefined;
    const currentLocationLabel = cleanString(req.body?.currentLocationLabel || '', 100);

    if (!busId || !routeId) {
      res.status(400).json({ error: 'Please choose both a bus and a route.' });
      return;
    }

    const trip = store.upsertTrip({
      id: forcedId || (req.body?.id ? cleanString(req.body.id, 80) : undefined),
      busId,
      routeId,
      driverId,
      status,
      departureTime,
      delayMinutes,
      routeProgress,
      autoAdvance,
      speedKmh,
      currentLocationLabel,
    });
    if (!trip) {
      res.status(400).json({ error: 'Selected bus or route could not be found (routes need at least 2 stops).' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ trip });
  };

  app.post('/api/admin/trips', requireRole('admin'), (req, res) => handleSaveTrip(req, res));
  app.put('/api/admin/trips/:id', requireRole('admin'), (req, res) =>
    handleSaveTrip(req, res, cleanString(req.params.id, 80)),
  );

  app.delete('/api/admin/trips/:id', requireRole('admin'), (req, res) => {
    const ok = store.deleteTrip(cleanString(req.params.id, 80));
    if (!ok) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ ok: true });
  });

  const handleSaveAlert = (req: Request, res: Response, forcedId?: string) => {
    const id = forcedId || cleanString(req.body?.id || `alert-${Date.now()}`, 64);
    const title = cleanString(req.body?.title, 100);
    const message = cleanString(req.body?.message, 280);
    const allowedSeverity = ['info', 'warning', 'delay'] as const;
    const severity = allowedSeverity.includes(req.body?.severity) ? req.body.severity : 'info';
    const routeId = req.body?.routeId ? cleanString(req.body.routeId, 64) : undefined;
    const active = req.body?.active !== false;

    if (!title || !message) {
      res.status(400).json({ error: 'Alert title and message are required.' });
      return;
    }
    const alert: ServiceAlert = { id, title, message, severity, routeId, active, createdAt: Date.now() };
    store.upsertAlert(alert);
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ alert });
  };

  app.post('/api/admin/alerts', requireRole('admin'), (req, res) => handleSaveAlert(req, res));
  app.put('/api/admin/alerts/:id', requireRole('admin'), (req, res) =>
    handleSaveAlert(req, res, cleanString(req.params.id, 64)),
  );

  app.delete('/api/admin/alerts/:id', requireRole('admin'), (req, res) => {
    const ok = store.deleteAlert(cleanString(req.params.id, 64));
    if (!ok) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    broadcast('transit:snapshot', store.getSnapshot());
    res.json({ ok: true });
  });

  app.patch('/api/admin/trips/:tripId/stops/:stopId', requireRole('admin'), (req, res) => {
    const allowed = ['passed', 'current', 'approaching', 'upcoming', 'skipped'] as const;
    const status = req.body?.status;
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid stop status.' });
      return;
    }
    const trip = store.updateTripStopStatus(
      cleanString(req.params.tripId, 80),
      cleanString(req.params.stopId, 64),
      status,
    );
    if (!trip) {
      res.status(404).json({ error: 'Trip or stop event not found.' });
      return;
    }
    broadcast('trips:updated', [trip]);
    res.json({ trip });
  });

  // --- Frontend Serving ---
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const shutdown = async () => {
    clearInterval(tickInterval);
    await store.close();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SMART TRACK server listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start SMART TRACK server:', err);
  process.exit(1);
});
