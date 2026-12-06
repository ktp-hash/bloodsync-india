export interface BloodCentreItem {
  id: string
  name: string
  city: 'Bengaluru' | 'Mumbai'
  address: string
  distance_km: number
  units: Record<string, number> // e.g. { "O-_PRBC": 0, "B+_PRBC": 12, ... }
  updated_ago: string
  is_verified: boolean
  is_24x7: boolean
  phone: string
  form_28c: string
  eraktkosh_id: string
}

export interface MockDonor {
  id: string
  name: string
  blood_group: string
  city?: 'Bengaluru' | 'Mumbai'
  distance_km: number
  masked_phone: string
  last_donation_days_ago: number
  is_available: boolean
}

export const MOCK_BLOOD_CENTRES: BloodCentreItem[] = [
  {
    id: 'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101',
    name: 'Manipal Hospital Blood Centre',
    city: 'Bengaluru',
    address: 'HAL Old Airport Rd, Kodihalli, Bengaluru',
    distance_km: 2.4,
    units: {
      'O-_PRBC': 0,
      'O-_Whole Blood': 0,
      'O-_Platelets': 1,
      'O+_PRBC': 24,
      'B+_PRBC': 18,
      'A+_PRBC': 15,
      'AB+_PRBC': 8,
      'A-_PRBC': 2,
      'B-_PRBC': 1,
    },
    updated_ago: 'Updated 12 min ago',
    is_verified: true,
    is_24x7: true,
    phone: '+91 80 2502 4444',
    form_28c: 'KTK/28C/MAN-0412',
    eraktkosh_id: 'ERK-KA-0941',
  },
  {
    id: 'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1102',
    name: "St. John's Medical College Blood Centre",
    city: 'Bengaluru',
    address: 'Sarjapur Rd, John Nagar, Koramangala, Bengaluru',
    distance_km: 3.8,
    units: {
      'O-_PRBC': 0,
      'O-_Whole Blood': 1,
      'O-_Platelets': 0,
      'O+_PRBC': 32,
      'B+_PRBC': 22,
      'A+_PRBC': 19,
      'AB+_PRBC': 6,
      'A-_PRBC': 3,
      'B-_PRBC': 2,
    },
    updated_ago: 'Updated 18 min ago',
    is_verified: true,
    is_24x7: true,
    phone: '+91 80 2206 5000',
    form_28c: 'KTK/28C/STJ-1188',
    eraktkosh_id: 'ERK-KA-0122',
  },
  {
    id: 'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1103',
    name: 'Apollo Hospital Blood Centre',
    city: 'Bengaluru',
    address: '154/11 Bannerghatta Road, Opp. IIM-B, Bengaluru',
    distance_km: 5.2,
    units: {
      'O-_PRBC': 1,
      'O-_Whole Blood': 2,
      'O-_Platelets': 0,
      'O+_PRBC': 14,
      'B+_PRBC': 31,
      'A+_PRBC': 12,
      'AB+_PRBC': 4,
      'A-_PRBC': 0,
      'B-_PRBC': 0,
    },
    updated_ago: 'Updated 5 min ago',
    is_verified: true,
    is_24x7: true,
    phone: '+91 80 2630 4050',
    form_28c: 'KTK/28C/APO-8821',
    eraktkosh_id: 'ERK-KA-0331',
  },
  {
    id: 'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1104',
    name: 'Rashtrotthana Blood Centre',
    city: 'Bengaluru',
    address: 'Kempegowda Nagar, Chamarajpet, Bengaluru',
    distance_km: 6.7,
    units: {
      'O-_PRBC': 2,
      'O-_Whole Blood': 3,
      'O-_Platelets': 2,
      'O+_PRBC': 45,
      'B+_PRBC': 38,
      'A+_PRBC': 28,
      'AB+_PRBC': 11,
      'A-_PRBC': 4,
      'B-_PRBC': 5,
    },
    updated_ago: 'Updated 32 min ago',
    is_verified: true,
    is_24x7: true,
    phone: '+91 80 2661 2730',
    form_28c: 'KTK/28C/RSH-0043',
    eraktkosh_id: 'ERK-KA-0019',
  },
  {
    id: 'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1105',
    name: 'Tata Memorial Hospital Blood Bank',
    city: 'Mumbai',
    address: 'Dr. E Borges Road, Parel, Mumbai',
    distance_km: 4.1,
    units: {
      'O-_PRBC': 0,
      'O-_Whole Blood': 1,
      'O-_Platelets': 0,
      'O+_PRBC': 50,
      'B+_PRBC': 42,
      'A+_PRBC': 35,
      'AB+_PRBC': 14,
      'A-_PRBC': 1,
      'B-_PRBC': 2,
    },
    updated_ago: 'Updated 10 min ago',
    is_verified: true,
    is_24x7: true,
    phone: '+91 22 2417 7000',
    form_28c: 'MAH/28C/TMH-0021',
    eraktkosh_id: 'ERK-MH-0112',
  },
]

export const MOCK_DONORS: MockDonor[] = [
  {
    id: 'd1',
    name: 'Vikram K.',
    blood_group: 'O-',
    city: 'Bengaluru',
    distance_km: 1.9,
    masked_phone: '+91 98*** **190',
    last_donation_days_ago: 112,
    is_available: true,
  },
  {
    id: 'd2',
    name: 'Ananya S.',
    blood_group: 'O-',
    city: 'Bengaluru',
    distance_km: 2.8,
    masked_phone: '+91 98*** **412',
    last_donation_days_ago: 124,
    is_available: true,
  },
  {
    id: 'd3',
    name: 'Rahul M.',
    blood_group: 'O-',
    city: 'Bengaluru',
    distance_km: 3.4,
    masked_phone: '+91 97*** **842',
    last_donation_days_ago: 98,
    is_available: true,
  },
  {
    id: 'd4',
    name: 'Pooja R.',
    blood_group: 'B+',
    city: 'Bengaluru',
    distance_km: 2.1,
    masked_phone: '+91 96*** **310',
    last_donation_days_ago: 105,
    is_available: true,
  },
  {
    id: 'd5',
    name: 'Karthik N.',
    blood_group: 'A+',
    city: 'Bengaluru',
    distance_km: 1.8,
    masked_phone: '+91 99*** **901',
    last_donation_days_ago: 92,
    is_available: true,
  },
  {
    id: 'd6',
    name: 'Sneha R.',
    blood_group: 'A+',
    city: 'Bengaluru',
    distance_km: 2.5,
    masked_phone: '+91 98*** **541',
    last_donation_days_ago: 95,
    is_available: true,
  },
  {
    id: 'd7',
    name: 'Arjun D.',
    blood_group: 'A-',
    city: 'Bengaluru',
    distance_km: 3.2,
    masked_phone: '+91 97*** **432',
    last_donation_days_ago: 110,
    is_available: true,
  },
  {
    id: 'd8',
    name: 'Deepa V.',
    blood_group: 'AB+',
    city: 'Bengaluru',
    distance_km: 2.7,
    masked_phone: '+91 95*** **218',
    last_donation_days_ago: 100,
    is_available: true,
  },
  {
    id: 'd9',
    name: 'Rohan G.',
    blood_group: 'O+',
    city: 'Bengaluru',
    distance_km: 1.5,
    masked_phone: '+91 94*** **873',
    last_donation_days_ago: 115,
    is_available: true,
  },
]

export const MOCK_INVENTORY_MATRIX = [
  { group: 'A+', wb: 14, prbc: 22, sdp: 4, rdp: 18, ffp: 30 },
  { group: 'A-', wb: 4, prbc: 6, sdp: 1, rdp: 5, ffp: 8 },
  { group: 'B+', wb: 19, prbc: 31, sdp: 5, rdp: 24, ffp: 42 },
  { group: 'B-', wb: 3, prbc: 5, sdp: 0, rdp: 4, ffp: 6 },
  { group: 'AB+', wb: 8, prbc: 12, sdp: 2, rdp: 11, ffp: 18 },
  { group: 'AB-', wb: 1, prbc: 2, sdp: 0, rdp: 2, ffp: 3 },
  { group: 'O+', wb: 25, prbc: 38, sdp: 6, rdp: 29, ffp: 55 },
  { group: 'O-', wb: 0, prbc: 0, sdp: 0, rdp: 1, ffp: 2 }, // Out of stock scenario
]
