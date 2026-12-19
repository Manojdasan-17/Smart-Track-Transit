import type { Bus, BusRoute, Driver, ServiceAlert, Stop, StopProgress, Trip } from '../src/types/transit';

export const CATALOG_VERSION = 3;

export function addMinutesToHHMM(hhmm: string, minutesToAdd: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const total = ((Number(hStr) * 60 + Number(mStr) + Math.round(minutesToAdd)) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatCurrentHHMM(offsetMin = 0): string {
  const d = new Date(Date.now() + offsetMin * 60_000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Verified Tiruchirappalli district bus stops with real-world coordinates
 * covering Central/Chatram/Panjappur hubs, East (NH-83), North-East (Kallanai/Lalgudi),
 * North (Samayapuram/Thuraiyur/Uppiliyapuram), North-West (Musiri/Thottiyam/Kattuputhur),
 * West (NH-81 Kulithalai), and South-West (NH-38 Manapparai/Thuvarankurichi).
 */
export const INITIAL_STOPS: Stop[] = [
  // Core Trichy City Hubs
  {
    id: 'stop-trichy-central',
    name: 'Trichy Central Bus Stand',
    villageCode: 'TCB',
    district: 'Tiruchirappalli',
    lat: 10.7995,
    lng: 78.6889,
    landmark: 'Main Platform Bay 4',
  },
  {
    id: 'stop-chatram',
    name: 'Chatram Bus Stand',
    villageCode: 'CHB',
    district: 'Tiruchirappalli',
    lat: 10.8314,
    lng: 78.6936,
    landmark: 'North City Town & Rural Hub',
  },
  {
    id: 'stop-panjappur',
    name: 'Panjappur',
    villageCode: 'PJP',
    district: 'Tiruchirappalli',
    lat: 10.7505,
    lng: 78.6481,
    landmark: 'Integrated Bus Terminus (NH-38)',
  },
  {
    id: 'stop-mannarpuram',
    name: 'Mannarpuram',
    villageCode: 'MNP',
    district: 'Tiruchirappalli',
    lat: 10.7906,
    lng: 78.6867,
    landmark: 'Mannarpuram 4-Road Junction',
  },
  {
    id: 'stop-tvs-tollgate',
    name: 'TVS Tollgate',
    villageCode: 'TVS',
    district: 'Tiruchirappalli',
    lat: 10.7884,
    lng: 78.6960,
    landmark: 'Highway Roundabout',
  },
  {
    id: 'stop-kk-nagar',
    name: 'K.K. Nagar',
    villageCode: 'KKN',
    district: 'Tiruchirappalli',
    lat: 10.7625,
    lng: 78.6886,
    landmark: 'K.K. Nagar Bus Terminus',
  },
  {
    id: 'stop-airport',
    name: 'Trichy Airport',
    villageCode: 'TRZ',
    district: 'Tiruchirappalli',
    lat: 10.7656,
    lng: 78.7150,
    landmark: 'International Terminal Gate',
  },
  {
    id: 'stop-woraiyur',
    name: 'Woraiyur',
    villageCode: 'WRY',
    district: 'Tiruchirappalli',
    lat: 10.8308,
    lng: 78.6799,
    landmark: 'Nachiyar Koil / Police Station',
  },
  {
    id: 'stop-thillai-nagar',
    name: 'Thillai Nagar',
    villageCode: 'TLN',
    district: 'Tiruchirappalli',
    lat: 10.8131,
    lng: 78.6764,
    landmark: '10th Cross / Kohinoor',
  },
  {
    id: 'stop-srirangam',
    name: 'Srirangam',
    villageCode: 'SRG',
    district: 'Tiruchirappalli',
    lat: 10.8586,
    lng: 78.6897,
    landmark: 'Raja Gopuram Gate',
  },
  {
    id: 'stop-thiruvanaikoil',
    name: 'Thiruvanaikoil',
    villageCode: 'TVK',
    district: 'Tiruchirappalli',
    lat: 10.8525,
    lng: 78.7064,
    landmark: 'Jambukeswarar Temple Arch',
  },
  {
    id: 'stop-no1-tollgate',
    name: 'No. 1 Tollgate',
    villageCode: 'TLG',
    district: 'Tiruchirappalli',
    lat: 10.8771,
    lng: 78.7105,
    landmark: 'Kollidam North Junction',
  },

  // East Corridor (NH-83 / Thiruverumbur–Navalpattu–BHEL–Thuvakudi)
  {
    id: 'stop-kattur',
    name: 'Kattur',
    villageCode: 'KTR',
    district: 'Tiruchirappalli',
    lat: 10.7929,
    lng: 78.7327,
    landmark: 'Kattur Bazaar Arch',
  },
  {
    id: 'stop-thiruverumbur',
    name: 'Thiruverumbur',
    villageCode: 'TVM',
    district: 'Tiruchirappalli',
    lat: 10.7885,
    lng: 78.7712,
    landmark: 'Erumbeshwarar Temple Road',
  },
  {
    id: 'stop-navalpattu',
    name: 'Navalpattu',
    villageCode: 'NVP',
    district: 'Tiruchirappalli',
    lat: 10.7518,
    lng: 78.7654,
    landmark: 'Anna Nagar Bus Shelter',
  },
  {
    id: 'stop-bhel',
    name: 'BHEL Township',
    villageCode: 'BHL',
    district: 'Tiruchirappalli',
    lat: 10.7745,
    lng: 78.7955,
    landmark: 'Kailasapuram Arch',
  },
  {
    id: 'stop-thuvakudi',
    name: 'Thuvakudi',
    villageCode: 'THD',
    district: 'Tiruchirappalli',
    lat: 10.7611,
    lng: 78.8213,
    landmark: 'NIT Trichy Main Gate',
  },

  // North-East Delta Corridor (Kallanai–Poovalur–Lalgudi–Pullambadi–Siruganur)
  {
    id: 'stop-kallanai',
    name: 'Kallanai',
    villageCode: 'KLN',
    district: 'Tiruchirappalli',
    lat: 10.8300,
    lng: 78.8100,
    landmark: 'Grand Anicut Dam Road',
  },
  {
    id: 'stop-kallikudi',
    name: 'Kallikudi',
    villageCode: 'KLK',
    district: 'Tiruchirappalli',
    lat: 10.8409,
    lng: 78.7444,
    landmark: 'Kallikudi Milk Depot',
  },
  {
    id: 'stop-poovalur',
    name: 'Poovalur',
    villageCode: 'PVL',
    district: 'Tiruchirappalli',
    lat: 10.8979,
    lng: 78.8332,
    landmark: 'Poovalur High School Stop',
  },
  {
    id: 'stop-lalgudi',
    name: 'Lalgudi',
    villageCode: 'LGD',
    district: 'Tiruchirappalli',
    lat: 10.8758,
    lng: 78.8184,
    landmark: 'Lalgudi Bazaar Stand',
  },
  {
    id: 'stop-pullambadi',
    name: 'Pullambadi',
    villageCode: 'PLB',
    district: 'Tiruchirappalli',
    lat: 10.9411,
    lng: 78.9082,
    landmark: 'Pullambadi Bus Stand',
  },
  {
    id: 'stop-irungalur',
    name: 'Irungalur',
    villageCode: 'IRG',
    district: 'Tiruchirappalli',
    lat: 10.9430,
    lng: 78.7617,
    landmark: 'SRM Medical College Road',
  },
  {
    id: 'stop-siruganur',
    name: 'Siruganur',
    villageCode: 'SGN',
    district: 'Tiruchirappalli',
    lat: 11.0147,
    lng: 78.7931,
    landmark: 'NH-38 Junction',
  },

  // North Corridor (Samayapuram–Manachanallur–Pulivalam–Thuraiyur–Uppiliyapuram)
  {
    id: 'stop-samayapuram',
    name: 'Samayapuram',
    villageCode: 'SMP',
    district: 'Tiruchirappalli',
    lat: 10.9317,
    lng: 78.7429,
    landmark: 'Mariamman Temple 4-Road',
  },
  {
    id: 'stop-manachanallur',
    name: 'Manachanallur',
    villageCode: 'MNC',
    district: 'Tiruchirappalli',
    lat: 10.9038,
    lng: 78.6989,
    landmark: 'Town Panchayat Bus Stand',
  },
  {
    id: 'stop-pulivalam',
    name: 'Pulivalam',
    villageCode: 'PVM',
    district: 'Tiruchirappalli',
    lat: 11.0154,
    lng: 78.6354,
    landmark: 'Pulivalam Main Road',
  },
  {
    id: 'stop-thuraiyur',
    name: 'Thuraiyur',
    villageCode: 'TRY',
    district: 'Tiruchirappalli',
    lat: 11.1489,
    lng: 78.5964,
    landmark: 'Thuraiyur Bus Terminal',
  },
  {
    id: 'stop-uppiliyapuram',
    name: 'Uppiliyapuram',
    villageCode: 'UPL',
    district: 'Tiruchirappalli',
    lat: 11.2635,
    lng: 78.5139,
    landmark: 'Uppiliyapuram Bus Stand',
  },

  // North-West Cauvery Bank Corridor (Nochiayam–Gunaseelam–Musiri–Thottiyam–Kattuputhur)
  {
    id: 'stop-nochiayam',
    name: 'Nochiayam',
    villageCode: 'NCY',
    district: 'Tiruchirappalli',
    lat: 10.8748,
    lng: 78.6594,
    landmark: 'Kollidam Bridge Approach',
  },
  {
    id: 'stop-gunaseelam',
    name: 'Gunaseelam',
    villageCode: 'GNS',
    district: 'Tiruchirappalli',
    lat: 10.9163,
    lng: 78.5284,
    landmark: 'Prasanna Venkatachalapathy Arch',
  },
  {
    id: 'stop-musiri',
    name: 'Musiri',
    villageCode: 'MSR',
    district: 'Tiruchirappalli',
    lat: 10.9504,
    lng: 78.4426,
    landmark: 'Musiri Bus Stand',
  },
  {
    id: 'stop-jambunathapuram',
    name: 'Jambunathapuram',
    villageCode: 'JBP',
    district: 'Tiruchirappalli',
    lat: 11.0397,
    lng: 78.5041,
    landmark: 'Jambunathapuram Bazaar',
  },
  {
    id: 'stop-thathaiyangarpet',
    name: 'Thathaiyangarpet',
    villageCode: 'TTP',
    district: 'Tiruchirappalli',
    lat: 11.1378,
    lng: 78.4573,
    landmark: 'Town Panchayat Stand',
  },
  {
    id: 'stop-thottiyam',
    name: 'Thottiyam',
    villageCode: 'TTH',
    district: 'Tiruchirappalli',
    lat: 10.9859,
    lng: 78.3484,
    landmark: 'Thottiyam Bus Stand',
  },
  {
    id: 'stop-kattuputhur',
    name: 'Kattuputhur',
    villageCode: 'KPT',
    district: 'Tiruchirappalli',
    lat: 10.9937,
    lng: 78.2195,
    landmark: 'Kattuputhur Bus Terminus',
  },

  // West Corridor (NH-81 Karur Highway)
  {
    id: 'stop-jeeyapuram',
    name: 'Jeeyapuram',
    villageCode: 'JYP',
    district: 'Tiruchirappalli',
    lat: 10.8440,
    lng: 78.6050,
    landmark: 'Jeeyapuram Railway Gate',
  },
  {
    id: 'stop-sirugamani',
    name: 'Sirugamani',
    villageCode: 'SGM',
    district: 'Tiruchirappalli',
    lat: 10.8947,
    lng: 78.5311,
    landmark: 'Sirugamani Sugar Mill Stop',
  },
  {
    id: 'stop-pettaivaithalai',
    name: 'Pettaivaithalai',
    villageCode: 'PVT',
    district: 'Tiruchirappalli',
    lat: 10.8995,
    lng: 78.4929,
    landmark: 'Pettaivaithalai Bus Stand',
  },
  {
    id: 'stop-kulithalai',
    name: 'Kulithalai',
    villageCode: 'KLT',
    district: 'Karur',
    lat: 10.9373,
    lng: 78.4212,
    landmark: 'Kulithalai Town Stand (NH-81)',
  },

  // South-West Corridor (NH-38 Manapparai–Vaiyampatti–Marungapuri–Thuvarankurichi)
  {
    id: 'stop-manapparai',
    name: 'Manapparai',
    villageCode: 'MPR',
    district: 'Tiruchirappalli',
    lat: 10.6077,
    lng: 78.4258,
    landmark: 'Manapparai Bus Stand',
  },
  {
    id: 'stop-vaiyampatti',
    name: 'Vaiyampatti',
    villageCode: 'VYP',
    district: 'Tiruchirappalli',
    lat: 10.5509,
    lng: 78.3039,
    landmark: 'Vaiyampatti Main Road',
  },
  {
    id: 'stop-marungapuri',
    name: 'Marungapuri',
    villageCode: 'MRG',
    district: 'Tiruchirappalli',
    lat: 10.4363,
    lng: 78.4109,
    landmark: 'Marungapuri Taluk Junction',
  },
  {
    id: 'stop-thuvarankurichi',
    name: 'Thuvarankurichi',
    villageCode: 'TVR',
    district: 'Tiruchirappalli',
    lat: 10.3758,
    lng: 78.3872,
    landmark: 'Thuvarankurichi Bus Stand',
  },
];

export const INITIAL_ROUTES: BusRoute[] = [
  // Exact Route 1: Srirangam -> Thiruvanaikoil -> Chatram -> Woraiyur -> Thillai Nagar -> Central
  {
    id: 'route-1',
    routeNumber: '1',
    name: 'Srirangam – Central Bus Stand (via Chatram)',
    originStopId: 'stop-srirangam',
    destinationStopId: 'stop-trichy-central',
    stops: [
      { stopId: 'stop-srirangam', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-thiruvanaikoil', order: 1, distanceFromStartKm: 2, scheduledOffsetMin: 6 },
      { stopId: 'stop-chatram', order: 2, distanceFromStartKm: 5, scheduledOffsetMin: 14 },
      { stopId: 'stop-woraiyur', order: 3, distanceFromStartKm: 7, scheduledOffsetMin: 20 },
      { stopId: 'stop-thillai-nagar', order: 4, distanceFromStartKm: 9, scheduledOffsetMin: 26 },
      { stopId: 'stop-trichy-central', order: 5, distanceFromStartKm: 12, scheduledOffsetMin: 34 },
    ],
    totalDistanceKm: 12,
    estimatedDurationMin: 34,
    frequencyMin: 10,
    firstDeparture: '05:00',
    lastDeparture: '22:30',
    busType: 'Town',
    popular: true,
    fareBaseInr: 7,
    active: true,
  },
  // Exact Route P1: Panjappur -> K.K. Nagar -> Airport -> TVS Tollgate -> Mannarpuram -> Central -> Chatram
  {
    id: 'route-p1',
    routeNumber: 'P1',
    name: 'Panjappur – Chatram (via Airport & Central)',
    originStopId: 'stop-panjappur',
    destinationStopId: 'stop-chatram',
    stops: [
      { stopId: 'stop-panjappur', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-kk-nagar', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 11 },
      { stopId: 'stop-airport', order: 2, distanceFromStartKm: 9, scheduledOffsetMin: 19 },
      { stopId: 'stop-tvs-tollgate', order: 3, distanceFromStartKm: 13, scheduledOffsetMin: 27 },
      { stopId: 'stop-mannarpuram', order: 4, distanceFromStartKm: 14, scheduledOffsetMin: 31 },
      { stopId: 'stop-trichy-central', order: 5, distanceFromStartKm: 16, scheduledOffsetMin: 36 },
      { stopId: 'stop-chatram', order: 6, distanceFromStartKm: 20, scheduledOffsetMin: 48 },
    ],
    totalDistanceKm: 20,
    estimatedDurationMin: 48,
    frequencyMin: 15,
    firstDeparture: '05:15',
    lastDeparture: '22:15',
    busType: 'Town',
    popular: true,
    fareBaseInr: 8,
    active: true,
  },
  // Corrected exact Route 101: Trichy Central -> Chatram -> Thiruvanaikoil -> No.1 Tollgate -> Nochiayam -> Gunaseelam -> Musiri
  {
    id: 'route-101',
    routeNumber: '101',
    name: 'Trichy Central – Musiri (Cauvery North Bank)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-musiri',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 12 },
      { stopId: 'stop-thiruvanaikoil', order: 2, distanceFromStartKm: 8, scheduledOffsetMin: 20 },
      { stopId: 'stop-no1-tollgate', order: 3, distanceFromStartKm: 11, scheduledOffsetMin: 27 },
      { stopId: 'stop-nochiayam', order: 4, distanceFromStartKm: 17, scheduledOffsetMin: 37 },
      { stopId: 'stop-gunaseelam', order: 5, distanceFromStartKm: 33, scheduledOffsetMin: 60 },
      { stopId: 'stop-musiri', order: 6, distanceFromStartKm: 44, scheduledOffsetMin: 78 },
    ],
    totalDistanceKm: 44,
    estimatedDurationMin: 78,
    frequencyMin: 25,
    firstDeparture: '05:30',
    lastDeparture: '21:30',
    busType: 'Rural Express',
    popular: true,
    fareBaseInr: 10,
    active: true,
  },
  // Exact Route 42A: NH-83 East corridor
  {
    id: 'route-42a',
    routeNumber: '42A',
    name: 'Trichy Central – Thuvakudi (NH-83 Shuttle)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-thuvakudi',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-mannarpuram', order: 1, distanceFromStartKm: 2, scheduledOffsetMin: 6 },
      { stopId: 'stop-tvs-tollgate', order: 2, distanceFromStartKm: 4, scheduledOffsetMin: 10 },
      { stopId: 'stop-kattur', order: 3, distanceFromStartKm: 9, scheduledOffsetMin: 19 },
      { stopId: 'stop-thiruverumbur', order: 4, distanceFromStartKm: 13, scheduledOffsetMin: 27 },
      { stopId: 'stop-bhel', order: 5, distanceFromStartKm: 17, scheduledOffsetMin: 34 },
      { stopId: 'stop-thuvakudi', order: 6, distanceFromStartKm: 21, scheduledOffsetMin: 42 },
    ],
    totalDistanceKm: 21,
    estimatedDurationMin: 42,
    frequencyMin: 15,
    firstDeparture: '05:45',
    lastDeparture: '22:00',
    busType: 'Town',
    popular: true,
    fareBaseInr: 8,
    active: true,
  },
  // Exact Route 42B: Navalpattu Link
  {
    id: 'route-42b',
    routeNumber: '42B',
    name: 'Trichy Central – Navalpattu – Thuvakudi',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-thuvakudi',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-tvs-tollgate', order: 1, distanceFromStartKm: 4, scheduledOffsetMin: 10 },
      { stopId: 'stop-kattur', order: 2, distanceFromStartKm: 9, scheduledOffsetMin: 20 },
      { stopId: 'stop-thiruverumbur', order: 3, distanceFromStartKm: 13, scheduledOffsetMin: 28 },
      { stopId: 'stop-navalpattu', order: 4, distanceFromStartKm: 18, scheduledOffsetMin: 38 },
      { stopId: 'stop-thuvakudi', order: 5, distanceFromStartKm: 25, scheduledOffsetMin: 50 },
    ],
    totalDistanceKm: 25,
    estimatedDurationMin: 50,
    frequencyMin: 30,
    firstDeparture: '06:00',
    lastDeparture: '21:15',
    busType: 'Ordinary',
    popular: false,
    fareBaseInr: 8,
    active: true,
  },
  // Exact Route 208: Trichy Central -> Chatram -> No.1 Tollgate -> Samayapuram -> Manachanallur -> Pulivalam -> Thuraiyur
  {
    id: 'route-208',
    routeNumber: '208',
    name: 'Trichy Central – Thuraiyur (via Samayapuram)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-thuraiyur',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 12 },
      { stopId: 'stop-no1-tollgate', order: 2, distanceFromStartKm: 11, scheduledOffsetMin: 24 },
      { stopId: 'stop-samayapuram', order: 3, distanceFromStartKm: 18, scheduledOffsetMin: 36 },
      { stopId: 'stop-manachanallur', order: 4, distanceFromStartKm: 28, scheduledOffsetMin: 50 },
      { stopId: 'stop-pulivalam', order: 5, distanceFromStartKm: 41, scheduledOffsetMin: 68 },
      { stopId: 'stop-thuraiyur', order: 6, distanceFromStartKm: 54, scheduledOffsetMin: 86 },
    ],
    totalDistanceKm: 54,
    estimatedDurationMin: 86,
    frequencyMin: 30,
    firstDeparture: '05:45',
    lastDeparture: '21:00',
    busType: 'Limited Stop',
    popular: true,
    fareBaseInr: 12,
    active: true,
  },
  // Exact Route 212: Extension to Uppiliyapuram
  {
    id: 'route-212',
    routeNumber: '212',
    name: 'Trichy Central – Uppiliyapuram (via Thuraiyur)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-uppiliyapuram',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 12 },
      { stopId: 'stop-no1-tollgate', order: 2, distanceFromStartKm: 11, scheduledOffsetMin: 24 },
      { stopId: 'stop-samayapuram', order: 3, distanceFromStartKm: 18, scheduledOffsetMin: 35 },
      { stopId: 'stop-manachanallur', order: 4, distanceFromStartKm: 28, scheduledOffsetMin: 49 },
      { stopId: 'stop-pulivalam', order: 5, distanceFromStartKm: 41, scheduledOffsetMin: 67 },
      { stopId: 'stop-thuraiyur', order: 6, distanceFromStartKm: 54, scheduledOffsetMin: 85 },
      { stopId: 'stop-uppiliyapuram', order: 7, distanceFromStartKm: 72, scheduledOffsetMin: 112 },
    ],
    totalDistanceKm: 72,
    estimatedDurationMin: 112,
    frequencyMin: 45,
    firstDeparture: '05:30',
    lastDeparture: '20:30',
    busType: 'Rural Express',
    popular: false,
    fareBaseInr: 14,
    active: true,
  },
  // Exact Route 68: Trichy Central -> Chatram -> Thiruvanaikoil -> Kallanai -> Lalgudi -> Poovalur -> Pullambadi
  {
    id: 'route-68',
    routeNumber: '68',
    name: 'Trichy Central – Pullambadi (via Kallanai & Lalgudi)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-pullambadi',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 12 },
      { stopId: 'stop-thiruvanaikoil', order: 2, distanceFromStartKm: 8, scheduledOffsetMin: 20 },
      { stopId: 'stop-kallikudi', order: 3, distanceFromStartKm: 13, scheduledOffsetMin: 29 },
      { stopId: 'stop-kallanai', order: 4, distanceFromStartKm: 19, scheduledOffsetMin: 38 },
      { stopId: 'stop-lalgudi', order: 5, distanceFromStartKm: 31, scheduledOffsetMin: 58 },
      { stopId: 'stop-poovalur', order: 6, distanceFromStartKm: 35, scheduledOffsetMin: 66 },
      { stopId: 'stop-pullambadi', order: 7, distanceFromStartKm: 45, scheduledOffsetMin: 84 },
    ],
    totalDistanceKm: 45,
    estimatedDurationMin: 84,
    frequencyMin: 30,
    firstDeparture: '06:00',
    lastDeparture: '20:45',
    busType: 'Ordinary',
    popular: true,
    fareBaseInr: 9,
    active: true,
  },
  // Exact Route 68A: Trichy -> Chatram -> No.1 Tollgate -> Irungalur -> Siruganur -> Pullambadi -> Lalgudi
  {
    id: 'route-68a',
    routeNumber: '68A',
    name: 'Trichy Central – Lalgudi (via Siruganur)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-lalgudi',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 12 },
      { stopId: 'stop-no1-tollgate', order: 2, distanceFromStartKm: 11, scheduledOffsetMin: 24 },
      { stopId: 'stop-irungalur', order: 3, distanceFromStartKm: 20, scheduledOffsetMin: 38 },
      { stopId: 'stop-siruganur', order: 4, distanceFromStartKm: 29, scheduledOffsetMin: 52 },
      { stopId: 'stop-pullambadi', order: 5, distanceFromStartKm: 44, scheduledOffsetMin: 74 },
      { stopId: 'stop-lalgudi', order: 6, distanceFromStartKm: 58, scheduledOffsetMin: 95 },
    ],
    totalDistanceKm: 58,
    estimatedDurationMin: 95,
    frequencyMin: 45,
    firstDeparture: '06:15',
    lastDeparture: '20:15',
    busType: 'Ordinary',
    popular: false,
    fareBaseInr: 10,
    active: true,
  },
  // Exact Route 305: Trichy -> Chatram -> No.1 Tollgate -> Nochiayam -> Gunaseelam -> Musiri -> Thottiyam -> Kattuputhur
  {
    id: 'route-305',
    routeNumber: '305',
    name: 'Trichy Central – Kattuputhur (via Musiri & Thottiyam)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-kattuputhur',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 12 },
      { stopId: 'stop-no1-tollgate', order: 2, distanceFromStartKm: 11, scheduledOffsetMin: 24 },
      { stopId: 'stop-nochiayam', order: 3, distanceFromStartKm: 17, scheduledOffsetMin: 35 },
      { stopId: 'stop-gunaseelam', order: 4, distanceFromStartKm: 33, scheduledOffsetMin: 56 },
      { stopId: 'stop-musiri', order: 5, distanceFromStartKm: 44, scheduledOffsetMin: 72 },
      { stopId: 'stop-thottiyam', order: 6, distanceFromStartKm: 59, scheduledOffsetMin: 94 },
      { stopId: 'stop-kattuputhur', order: 7, distanceFromStartKm: 75, scheduledOffsetMin: 118 },
    ],
    totalDistanceKm: 75,
    estimatedDurationMin: 118,
    frequencyMin: 40,
    firstDeparture: '05:45',
    lastDeparture: '20:00',
    busType: 'Rural Express',
    popular: true,
    fareBaseInr: 12,
    active: true,
  },
  // Exact Route 144: NH-81 West (Trichy Central -> Chatram -> Jeeyapuram -> Sirugamani -> Pettaivaithalai -> Kulithalai)
  {
    id: 'route-144',
    routeNumber: '144',
    name: 'Trichy Central – Kulithalai (NH-81 Cauvery South)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-kulithalai',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-chatram', order: 1, distanceFromStartKm: 5, scheduledOffsetMin: 13 },
      { stopId: 'stop-jeeyapuram', order: 2, distanceFromStartKm: 15, scheduledOffsetMin: 29 },
      { stopId: 'stop-sirugamani', order: 3, distanceFromStartKm: 23, scheduledOffsetMin: 42 },
      { stopId: 'stop-pettaivaithalai', order: 4, distanceFromStartKm: 31, scheduledOffsetMin: 54 },
      { stopId: 'stop-kulithalai', order: 5, distanceFromStartKm: 48, scheduledOffsetMin: 78 },
    ],
    totalDistanceKm: 48,
    estimatedDurationMin: 78,
    frequencyMin: 25,
    firstDeparture: '05:15',
    lastDeparture: '21:45',
    busType: 'Rural Express',
    popular: true,
    fareBaseInr: 10,
    active: true,
  },
  // Exact Route 75: NH-38 South-West (Trichy Central -> Panjappur -> Manapparai -> Vaiyampatti -> Marungapuri -> Thuvarankurichi)
  {
    id: 'route-75',
    routeNumber: '75',
    name: 'Trichy Central – Thuvarankurichi (via Manapparai)',
    originStopId: 'stop-trichy-central',
    destinationStopId: 'stop-thuvarankurichi',
    stops: [
      { stopId: 'stop-trichy-central', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-panjappur', order: 1, distanceFromStartKm: 7, scheduledOffsetMin: 14 },
      { stopId: 'stop-manapparai', order: 2, distanceFromStartKm: 39, scheduledOffsetMin: 56 },
      { stopId: 'stop-vaiyampatti', order: 3, distanceFromStartKm: 52, scheduledOffsetMin: 76 },
      { stopId: 'stop-marungapuri', order: 4, distanceFromStartKm: 69, scheduledOffsetMin: 98 },
      { stopId: 'stop-thuvarankurichi', order: 5, distanceFromStartKm: 79, scheduledOffsetMin: 112 },
    ],
    totalDistanceKm: 79,
    estimatedDurationMin: 112,
    frequencyMin: 30,
    firstDeparture: '05:00',
    lastDeparture: '21:30',
    busType: 'Limited Stop',
    popular: true,
    fareBaseInr: 15,
    active: true,
  },
  // Exact Route 308: Rural cross-taluk link (Musiri -> Jambunathapuram -> Thathaiyangarpet -> Pulivalam -> Thuraiyur)
  {
    id: 'route-308',
    routeNumber: '308',
    name: 'Musiri – Thuraiyur (via Thathaiyangarpet)',
    originStopId: 'stop-musiri',
    destinationStopId: 'stop-thuraiyur',
    stops: [
      { stopId: 'stop-musiri', order: 0, distanceFromStartKm: 0, scheduledOffsetMin: 0 },
      { stopId: 'stop-jambunathapuram', order: 1, distanceFromStartKm: 13, scheduledOffsetMin: 22 },
      { stopId: 'stop-thathaiyangarpet', order: 2, distanceFromStartKm: 26, scheduledOffsetMin: 44 },
      { stopId: 'stop-pulivalam', order: 3, distanceFromStartKm: 49, scheduledOffsetMin: 76 },
      { stopId: 'stop-thuraiyur', order: 4, distanceFromStartKm: 64, scheduledOffsetMin: 98 },
    ],
    totalDistanceKm: 64,
    estimatedDurationMin: 98,
    frequencyMin: 60,
    firstDeparture: '06:30',
    lastDeparture: '19:30',
    busType: 'Ordinary',
    popular: false,
    fareBaseInr: 10,
    active: true,
  },
];

function buildReverseRoute(route: BusRoute): BusRoute {
  const stopsMap = new Map(INITIAL_STOPS.map((s) => [s.id, s]));
  const originName = stopsMap.get(route.originStopId)?.name ?? 'Origin';
  const destName = stopsMap.get(route.destinationStopId)?.name ?? 'Destination';
  const cleanOrigin = originName.replace(' Bus Stand', '');
  const cleanDest = destName.replace(' Bus Stand', '');
  const reversedStops = [...route.stops]
    .reverse()
    .map((s, idx) => ({
      stopId: s.stopId,
      order: idx,
      distanceFromStartKm: Math.max(0, Math.round((route.totalDistanceKm - s.distanceFromStartKm) * 10) / 10),
      scheduledOffsetMin: Math.max(0, Math.round(route.estimatedDurationMin - s.scheduledOffsetMin)),
    }));

  return {
    ...route,
    id: `${route.id}-rev`,
    routeNumber: `${route.routeNumber}R`,
    name: `${cleanDest} – ${cleanOrigin} (Return)`,
    originStopId: route.destinationStopId,
    destinationStopId: route.originStopId,
    stops: reversedStops,
  };
}

const FORWARD_ROUTES: BusRoute[] = INITIAL_ROUTES.slice();
// Append bidirectional return corridors so every village-to-village pair works both ways
for (const forward of FORWARD_ROUTES) {
  INITIAL_ROUTES.push(buildReverseRoute(forward));
}

export const INITIAL_DRIVERS: Driver[] = [
  {
    id: 'driver-1',
    employeeCode: 'DRV-101',
    name: 'Karthikeyan S.',
    phone: '98421 00112',
    assignedBusId: 'bus-101-a',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-2',
    employeeCode: 'DRV-102',
    name: 'Murugesan P.',
    phone: '98421 00238',
    assignedBusId: 'bus-42a-1',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-3',
    employeeCode: 'DRV-103',
    name: 'Selvaraj M.',
    phone: '98421 00349',
    assignedBusId: 'bus-208-1',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-4',
    employeeCode: 'DRV-104',
    name: 'Lakshmi Narayanan R.',
    phone: '98421 00415',
    assignedBusId: 'bus-68-1',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-5',
    employeeCode: 'DRV-105',
    name: 'Palanisamy V.',
    phone: '98421 00560',
    assignedBusId: 'bus-305-1',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-6',
    employeeCode: 'DRV-106',
    name: 'Senthil Kumar T.',
    phone: '98421 00674',
    assignedBusId: 'bus-75-1',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-7',
    employeeCode: 'DRV-107',
    name: 'Ramesh Babu K.',
    phone: '98421 00781',
    assignedBusId: 'bus-144-1',
    hasPasscode: false,
    active: true,
  },
  {
    id: 'driver-8',
    employeeCode: 'DRV-108',
    name: 'Anbarasu N.',
    phone: '98421 00895',
    assignedBusId: 'bus-1-1',
    hasPasscode: false,
    active: true,
  },
];

export const INITIAL_BUSES: Bus[] = [
  {
    id: 'bus-1-1',
    registrationNumber: 'TN 45 N 1102',
    serviceName: '1 Srirangam Town Bus',
    routeId: 'route-1',
    driverId: 'driver-8',
    capacity: 48,
    busType: 'Town',
    status: 'active',
  },
  {
    id: 'bus-p1-1',
    registrationNumber: 'TN 45 N 1215',
    serviceName: 'P1 Panjappur – Airport Link',
    routeId: 'route-p1',
    driverId: null,
    capacity: 46,
    busType: 'Town',
    status: 'idle',
  },
  {
    id: 'bus-101-a',
    registrationNumber: 'TN 45 N 2418',
    serviceName: '101 Musiri Rural Express',
    routeId: 'route-101',
    driverId: 'driver-1',
    capacity: 52,
    busType: 'Rural Express',
    status: 'active',
  },
  {
    id: 'bus-101-b',
    registrationNumber: 'TN 45 N 2422',
    serviceName: '101 Musiri Next Service',
    routeId: 'route-101',
    driverId: null,
    capacity: 52,
    busType: 'Rural Express',
    status: 'idle',
  },
  {
    id: 'bus-42a-1',
    registrationNumber: 'TN 45 N 1804',
    serviceName: '42A Thuvakudi Shuttle',
    routeId: 'route-42a',
    driverId: 'driver-2',
    capacity: 46,
    busType: 'Town',
    status: 'active',
  },
  {
    id: 'bus-42b-1',
    registrationNumber: 'TN 45 N 1829',
    serviceName: '42B Navalpattu Service',
    routeId: 'route-42b',
    driverId: null,
    capacity: 46,
    busType: 'Ordinary',
    status: 'idle',
  },
  {
    id: 'bus-208-1',
    registrationNumber: 'TN 45 N 3109',
    serviceName: '208 Thuraiyur Express',
    routeId: 'route-208',
    driverId: 'driver-3',
    capacity: 54,
    busType: 'Limited Stop',
    status: 'active',
  },
  {
    id: 'bus-212-1',
    registrationNumber: 'TN 45 N 3314',
    serviceName: '212 Uppiliyapuram Express',
    routeId: 'route-212',
    driverId: null,
    capacity: 52,
    busType: 'Rural Express',
    status: 'idle',
  },
  {
    id: 'bus-68-1',
    registrationNumber: 'TN 45 N 1455',
    serviceName: '68 Lalgudi – Pullambadi',
    routeId: 'route-68',
    driverId: 'driver-4',
    capacity: 44,
    busType: 'Ordinary',
    status: 'idle',
  },
  {
    id: 'bus-68a-1',
    registrationNumber: 'TN 45 N 1488',
    serviceName: '68A Siruganur – Lalgudi',
    routeId: 'route-68a',
    driverId: null,
    capacity: 44,
    busType: 'Ordinary',
    status: 'idle',
  },
  {
    id: 'bus-305-1',
    registrationNumber: 'TN 45 N 2980',
    serviceName: '305 Kattuputhur Express',
    routeId: 'route-305',
    driverId: 'driver-5',
    capacity: 50,
    busType: 'Rural Express',
    status: 'idle',
  },
  {
    id: 'bus-144-1',
    registrationNumber: 'TN 45 N 2610',
    serviceName: '144 Kulithalai Express',
    routeId: 'route-144',
    driverId: 'driver-7',
    capacity: 52,
    busType: 'Rural Express',
    status: 'active',
  },
  {
    id: 'bus-75-1',
    registrationNumber: 'TN 45 N 3542',
    serviceName: '75 Manapparai – Thuvarankurichi',
    routeId: 'route-75',
    driverId: 'driver-6',
    capacity: 54,
    busType: 'Limited Stop',
    status: 'active',
  },
  {
    id: 'bus-308-1',
    registrationNumber: 'TN 45 N 2740',
    serviceName: '308 Musiri – Thuraiyur Link',
    routeId: 'route-308',
    driverId: null,
    capacity: 46,
    busType: 'Ordinary',
    status: 'idle',
  },
];

export const MIN_BUSES_PER_ROUTE = 5;

const SERVICE_SLOT_LABELS = [
  'First Service',
  'Express Service',
  'Midday Service',
  'Afternoon Service',
  'Evening Service',
  'Night Service',
];

// Ensure every route (forward & return) has at least 5 unique buses
function expandFleetToMinimum(): void {
  const stopsMap = new Map(INITIAL_STOPS.map((s) => [s.id, s]));
  let regSeq = 4100;

  for (const route of INITIAL_ROUTES) {
    const existing = INITIAL_BUSES.filter((b) => b.routeId === route.id);
    const destName = (stopsMap.get(route.destinationStopId)?.name ?? 'Town').replace(' Bus Stand', '');
    for (let slot = existing.length + 1; slot <= MIN_BUSES_PER_ROUTE; slot++) {
      regSeq += 3;
      const slotLabel = SERVICE_SLOT_LABELS[(slot - 1) % SERVICE_SLOT_LABELS.length];
      INITIAL_BUSES.push({
        id: `bus-${route.id}-${slot}`,
        registrationNumber: `TN 45 N ${regSeq}`,
        serviceName: `${route.routeNumber} ${destName} ${slotLabel}`,
        routeId: route.id,
        driverId: null,
        capacity: route.busType === 'Town' ? 46 : 52,
        busType: route.busType,
        status: 'idle',
      });
    }
  }
}

expandFleetToMinimum();

export function buildStopEvents(
  route: BusRoute,
  stopsMap: Map<string, Stop>,
  departureTime: string,
  routeProgress: number,
  isLive: boolean,
  delayMinutes = 0,
): StopProgress[] {
  const n = route.stops.length;
  const maxIdx = Math.max(1, n - 1);
  const floatPos = Math.max(0, Math.min(1, routeProgress)) * maxIdx;

  return route.stops.map((rs, idx) => {
    const stop = stopsMap.get(rs.stopId);
    const scheduledTime = addMinutesToHHMM(departureTime, rs.scheduledOffsetMin);
    const adjustedTime = addMinutesToHHMM(scheduledTime, delayMinutes);

    let status: StopProgress['status'] = 'upcoming';
    let actualTime: string | undefined;

    if (!isLive) {
      status = 'upcoming';
    } else if (floatPos >= idx + 0.12) {
      status = 'passed';
      actualTime = adjustedTime;
    } else if (Math.abs(floatPos - idx) < 0.12) {
      status = 'current';
      actualTime = adjustedTime;
    } else if (idx === Math.floor(floatPos) + 1 && floatPos - Math.floor(floatPos) >= 0.45) {
      status = 'approaching';
    } else {
      status = 'upcoming';
    }

    return {
      stopId: rs.stopId,
      stopName: stop?.name ?? rs.stopId,
      order: rs.order,
      status,
      scheduledTime,
      actualTime,
      distanceFromStartKm: rs.distanceFromStartKm,
      lat: stop?.lat ?? 10.8,
      lng: stop?.lng ?? 78.7,
    };
  });
}

export function interpolateRoutePoint(
  route: BusRoute,
  stopsMap: Map<string, Stop>,
  routeProgress: number,
): { lat: number; lng: number; heading: number; segmentIndex: number; label: string; nextStopName: string } {
  const validStops = route.stops
    .map((rs) => stopsMap.get(rs.stopId))
    .filter((s): s is Stop => Boolean(s));
  if (validStops.length === 0) {
    return { lat: 10.7995, lng: 78.6889, heading: 90, segmentIndex: 0, label: 'Trichy Central', nextStopName: 'Next Stop' };
  }
  if (validStops.length === 1) {
    return {
      lat: validStops[0].lat,
      lng: validStops[0].lng,
      heading: 0,
      segmentIndex: 0,
      label: `At ${validStops[0].name}`,
      nextStopName: validStops[0].name,
    };
  }

  const clamped = Math.max(0, Math.min(1, routeProgress));
  const scaled = clamped * (validStops.length - 1);
  const segIdx = Math.min(validStops.length - 2, Math.floor(scaled));
  const t = scaled - segIdx;

  const from = validStops[segIdx];
  const to = validStops[segIdx + 1];

  const lat = from.lat + (to.lat - from.lat) * t;
  const lng = from.lng + (to.lng - from.lng) * t;
  const heading = bearingDeg(from.lat, from.lng, to.lat, to.lng);

  let label = `Near ${from.name}`;
  if (t < 0.12) {
    label = `At ${from.name}`;
  } else if (t > 0.7) {
    label = `Approaching ${to.name}`;
  } else {
    label = `Between ${from.name} & ${to.name}`;
  }

  const nextStopName = to.name;

  return { lat, lng, heading, segmentIndex: segIdx, label, nextStopName };
}

export function createInitialTrips(stops: Stop[], routes: BusRoute[], buses: Bus[] = INITIAL_BUSES): Trip[] {
  const stopsMap = new Map(stops.map((s) => [s.id, s]));
  const routesMap = new Map(routes.map((r) => [r.id, r]));

  const now = Date.now();
  const makeTrip = (
    id: string,
    busId: string,
    routeId: string,
    driverId: string | null,
    status: Trip['status'],
    depOffsetMin: number,
    routeProgress: number,
    delayMinutes: number,
    speedKmh: number,
    autoAdvance: boolean,
  ): Trip | null => {
    const route = routesMap.get(routeId);
    if (!route) return null;
    const dep = formatCurrentHHMM(depOffsetMin);
    const arr = addMinutesToHHMM(dep, route.estimatedDurationMin + delayMinutes);
    const interp = interpolateRoutePoint(route, stopsMap, routeProgress);
    const isLive = status === 'live' || status === 'delayed';
    const events = buildStopEvents(route, stopsMap, dep, routeProgress, isLive, delayMinutes);

    return {
      id,
      busId,
      routeId: route.id,
      driverId,
      status,
      departureTime: dep,
      arrivalTime: arr,
      delayMinutes,
      currentLat: interp.lat,
      currentLng: interp.lng,
      heading: interp.heading,
      speedKmh: isLive ? speedKmh : 0,
      currentStopIndex: interp.segmentIndex,
      routeProgress,
      gpsSource: isLive ? 'route_tracker' : 'none',
      lastUpdated: isLive ? now : now - 10 * 60_000,
      stopEvents: events,
      nextStopName: interp.nextStopName,
      currentLocationLabel: isLive ? interp.label : `Scheduled from ${stopsMap.get(route.originStopId)?.name ?? 'Origin'}`,
      startedAt: isLive ? now - 20 * 60_000 : undefined,
      autoAdvance,
    };
  };

  // Seed core live & delayed trips first so key corridors stay live immediately
  const seeded: Trip[] = [
    makeTrip('trip-1-live', 'bus-1-1', 'route-1', 'driver-8', 'live', -12, 0.42, 0, 26, true),
    makeTrip('trip-101-live', 'bus-101-a', 'route-101', 'driver-1', 'live', -26, 0.36, 0, 40, true),
    makeTrip('trip-101-next', 'bus-101-b', 'route-101', null, 'scheduled', 22, 0, 0, 0, false),
    makeTrip('trip-42a-live', 'bus-42a-1', 'route-42a', 'driver-2', 'live', -15, 0.34, 0, 34, true),
    makeTrip('trip-208-delayed', 'bus-208-1', 'route-208', 'driver-3', 'delayed', -32, 0.54, 8, 28, true),
    makeTrip('trip-144-live', 'bus-144-1', 'route-144', 'driver-7', 'live', -22, 0.38, 0, 42, true),
    makeTrip('trip-75-live', 'bus-75-1', 'route-75', 'driver-6', 'live', -28, 0.32, 0, 48, true),
    makeTrip('trip-p1-sched', 'bus-p1-1', 'route-p1', null, 'scheduled', 12, 0, 0, 0, false),
    makeTrip('trip-42b-sched', 'bus-42b-1', 'route-42b', null, 'scheduled', 16, 0, 0, 0, false),
    makeTrip('trip-68-sched', 'bus-68-1', 'route-68', 'driver-4', 'scheduled', 18, 0, 0, 0, false),
    makeTrip('trip-68a-sched', 'bus-68a-1', 'route-68a', null, 'scheduled', 30, 0, 0, 0, false),
    makeTrip('trip-212-sched', 'bus-212-1', 'route-212', null, 'scheduled', 28, 0, 0, 0, false),
    makeTrip('trip-305-sched', 'bus-305-1', 'route-305', 'driver-5', 'scheduled', 35, 0, 0, 0, false),
    makeTrip('trip-308-sched', 'bus-308-1', 'route-308', null, 'scheduled', 40, 0, 0, 0, false),
  ].filter((t): t is Trip => Boolean(t));

  // Guarantee minimum 5 trips (live + upcoming scheduled) for every active route & direction
  const usedBusIds = new Set(seeded.map((t) => t.busId));
  for (const route of routes) {
    const existingForRoute = seeded.filter((t) => t.routeId === route.id);
    if (existingForRoute.length >= MIN_BUSES_PER_ROUTE) continue;

    const routeBuses = buses.filter((b) => b.routeId === route.id);
    const availableBuses = routeBuses.filter((b) => !usedBusIds.has(b.id));
    const cadenceMin = Math.max(15, Math.min(40, route.frequencyMin || 25));

    let needed = MIN_BUSES_PER_ROUTE - existingForRoute.length;
    let slotIdx = 0;

    // Make the first bus on major return corridors live so return searches feel alive too
    const makeFirstLive = existingForRoute.length === 0 && route.id.endsWith('-rev') && route.popular;

    while (needed > 0 && routeBuses.length > 0) {
      const bus = availableBuses[slotIdx] ?? routeBuses[slotIdx % routeBuses.length];
      slotIdx += 1;
      const tripId = `trip-${route.id}-slot-${existingForRoute.length + slotIdx}`;
      if (seeded.some((t) => t.id === tripId)) continue;

      const isSlotLive = makeFirstLive && slotIdx === 1;
      const offsetMin = isSlotLive
        ? -Math.min(18, Math.round(route.estimatedDurationMin * 0.25))
        : (existingForRoute.length + slotIdx - (makeFirstLive ? 1 : 0)) * cadenceMin;
      const progress = isSlotLive ? 0.22 : 0;

      const trip = makeTrip(
        tripId,
        bus.id,
        route.id,
        bus.driverId,
        isSlotLive ? 'live' : 'scheduled',
        offsetMin,
        progress,
        0,
        isSlotLive ? 34 : 0,
        isSlotLive,
      );
      if (trip) {
        seeded.push(trip);
        usedBusIds.add(bus.id);
        needed -= 1;
      }
    }
  }

  return seeded;
}

export const INITIAL_ALERTS: ServiceAlert[] = [
  {
    id: 'alert-1',
    title: 'Minor delay near Samayapuram',
    message: 'Bus 208 (Thuraiyur Express) is running about 8 minutes late due to temple road traffic.',
    severity: 'delay',
    routeId: 'route-208',
    active: true,
    createdAt: Date.now() - 25 * 60_000,
  },
  {
    id: 'alert-2',
    title: 'Airport & Panjappur shuttle running',
    message: 'Route P1 connects Panjappur, K.K. Nagar, Trichy Airport, Central, and Chatram every 15 minutes.',
    severity: 'info',
    routeId: 'route-p1',
    active: true,
    createdAt: Date.now() - 60 * 60_000,
  },
];
