import { type AnyBulkWriteOperation, type Db, type Document, type Filter, MongoClient } from 'mongodb';
import type { Bus, BusRoute, Driver, ServiceAlert, Stop, Trip } from '../src/types/transit';

export interface CredentialRecord {
  salt: string;
  hash: string;
}

export interface TransitDatabaseState {
  catalogVersion?: number;
  stops: Stop[];
  routes: BusRoute[];
  buses: Bus[];
  drivers: Driver[];
  trips: Trip[];
  alerts: ServiceAlert[];
  adminCredential: CredentialRecord | null;
  driverCredentials: Record<string, CredentialRecord>;
}

interface MetaDocument {
  _id: string;
  catalogVersion: number;
  adminCredential: CredentialRecord | null;
  driverCredentials: Record<string, CredentialRecord>;
  updatedAt: number;
}

const META_DOC_ID = 'app_meta';
const DEFAULT_DB_NAME = 'smart_track';

function isValidMongoUri(uri: string): boolean {
  return uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://');
}

function sanitizeDbName(raw: string | undefined): string {
  const cleaned = (raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : DEFAULT_DB_NAME;
}

function stripMongoId<T extends object>(doc: T & { _id?: unknown }): T {
  const copy = { ...doc };
  delete copy._id;
  return copy as T;
}

export class MongoTransitAdapter {
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private dbName: string = DEFAULT_DB_NAME;
  private connected = false;
  private syncChain: Promise<void> = Promise.resolve();

  public isConnected(): boolean {
    return this.connected && this.db !== null;
  }

  public getDbName(): string | null {
    return this.connected ? this.dbName : null;
  }

  public async connect(): Promise<boolean> {
    const uri = (process.env.MONGODB_URI ?? '').trim();
    if (!uri) {
      console.log('MONGODB_URI not set — running with local JSON fallback store (data/transit-store.json).');
      return false;
    }

    if (!isValidMongoUri(uri)) {
      console.error('MONGODB_URI must start with mongodb:// or mongodb+srv:// — falling back to local JSON store.');
      return false;
    }

    this.dbName = sanitizeDbName(process.env.MONGODB_DB_NAME);

    try {
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        maxPoolSize: 10,
      });
      await client.connect();
      const db = client.db(this.dbName);
      await db.command({ ping: 1 });

      // Ensure unique & lookup indexes for all collections
      await Promise.all([
        db.collection('stops').createIndex({ id: 1 }, { unique: true }),
        db.collection('routes').createIndex({ id: 1 }, { unique: true }),
        db.collection('buses').createIndex({ id: 1 }, { unique: true }),
        db.collection('drivers').createIndex({ id: 1 }, { unique: true }),
        db.collection('trips').createIndex({ id: 1 }, { unique: true }),
        db.collection('trips').createIndex({ busId: 1 }),
        db.collection('trips').createIndex({ routeId: 1 }),
        db.collection('trips').createIndex({ status: 1 }),
        db.collection('alerts').createIndex({ id: 1 }, { unique: true }),
      ]);

      this.client = client;
      this.db = db;
      this.connected = true;
      console.log(`Connected to MongoDB database "${this.dbName}".`);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown connection error';
      console.error(`MongoDB connection failed (${message}) — falling back to local JSON store.`);
      this.connected = false;
      this.db = null;
      if (this.client) {
        try {
          await this.client.close();
        } catch {
          // Ignore close error
        }
        this.client = null;
      }
      return false;
    }
  }

  public async loadAll(): Promise<TransitDatabaseState | null> {
    if (!this.db) return null;

    const [stopsRaw, routesRaw, busesRaw, driversRaw, tripsRaw, alertsRaw, meta] =
      await Promise.all([
        this.db.collection<Stop>('stops').find({}).toArray(),
        this.db.collection<BusRoute>('routes').find({}).toArray(),
        this.db.collection<Bus>('buses').find({}).toArray(),
        this.db.collection<Driver>('drivers').find({}).toArray(),
        this.db.collection<Trip>('trips').find({}).toArray(),
        this.db.collection<ServiceAlert>('alerts').find({}).toArray(),
        this.db.collection<MetaDocument>('meta').findOne({ _id: META_DOC_ID }),
      ]);

    const stops = stopsRaw.map((doc) => stripMongoId(doc));
    const routes = routesRaw.map((doc) => stripMongoId(doc));
    if (stops.length === 0 || routes.length === 0) {
      return null;
    }

    return {
      catalogVersion: meta?.catalogVersion ?? 1,
      stops,
      routes,
      buses: busesRaw.map((doc) => stripMongoId(doc)),
      drivers: driversRaw.map((doc) => stripMongoId(doc)),
      trips: tripsRaw.map((doc) => stripMongoId(doc)),
      alerts: alertsRaw.map((doc) => stripMongoId(doc)),
      adminCredential: meta?.adminCredential ?? null,
      driverCredentials: meta?.driverCredentials ?? {},
    };
  }

  private async syncCollection<T extends Document & { id: string }>(
    collectionName: string,
    items: T[],
  ): Promise<void> {
    if (!this.db) return;
    const col = this.db.collection<T>(collectionName);
    const ids = items.map((item) => String(item.id));

    if (items.length > 0) {
      const ops: AnyBulkWriteOperation<T>[] = items.map((item) => ({
        replaceOne: {
          filter: { id: String(item.id) } as Filter<T>,
          replacement: { ...item },
          upsert: true,
        },
      }));
      await col.bulkWrite(ops, { ordered: false });
      await col.deleteMany({ id: { $nin: ids } } as Filter<T>);
    } else {
      await col.deleteMany({});
    }
  }

  public syncAll(state: TransitDatabaseState): Promise<void> {
    if (!this.db) return Promise.resolve();

    // Deep snapshot to prevent mutation races while queued writes execute
    const snapshot: TransitDatabaseState = {
      catalogVersion: state.catalogVersion ?? 1,
      stops: state.stops.map((s) => ({ ...s })),
      routes: state.routes.map((r) => ({ ...r, stops: r.stops.map((rs) => ({ ...rs })) })),
      buses: state.buses.map((b) => ({ ...b })),
      drivers: state.drivers.map((d) => ({ ...d })),
      trips: state.trips.map((t) => ({
        ...t,
        stopEvents: t.stopEvents.map((ev) => ({ ...ev })),
      })),
      alerts: state.alerts.map((a) => ({ ...a })),
      adminCredential: state.adminCredential ? { ...state.adminCredential } : null,
      driverCredentials: { ...state.driverCredentials },
    };

    this.syncChain = this.syncChain
      .then(async () => {
        if (!this.db) return;
        await Promise.all([
          this.syncCollection('stops', snapshot.stops),
          this.syncCollection('routes', snapshot.routes),
          this.syncCollection('buses', snapshot.buses),
          this.syncCollection('drivers', snapshot.drivers),
          this.syncCollection('trips', snapshot.trips),
          this.syncCollection('alerts', snapshot.alerts),
          this.db.collection<MetaDocument>('meta').replaceOne(
            { _id: META_DOC_ID },
            {
              catalogVersion: snapshot.catalogVersion ?? 1,
              adminCredential: snapshot.adminCredential,
              driverCredentials: snapshot.driverCredentials,
              updatedAt: Date.now(),
            },
            { upsert: true },
          ),
        ]);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Unknown write error';
        console.error(`MongoDB sync warning: ${msg}`);
      });

    return this.syncChain;
  }

  public async close(): Promise<void> {
    try {
      await this.syncChain;
    } catch {
      // Ignore pending write error on shutdown
    }
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
      this.connected = false;
    }
  }
}
