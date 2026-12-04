export type SeatPreference =
  | 'Front Row'
  | 'Center Hall'
  | 'VIP Balcony'
  | 'Standard Seating';

export const SEAT_PREFERENCES: SeatPreference[] = [
  'Front Row',
  'Center Hall',
  'VIP Balcony',
  'Standard Seating',
];

export const EVENT_CATEGORIES = [
  'General',
  'Seminar',
  'Exhibition',
  'Workshop',
  'Competition',
  'Cultural',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const IBA_IET_DEPARTMENTS = [
  'BS Computer Science',
  'BS Software Engineering',
  'BS Artificial Intelligence',
  'BE Electrical Engineering',
  'BBA (Business Administration)',
  'BS Mathematics & Data Science',
  'Faculty / Staff',
] as const;

export const IBA_IET_SEMESTERS = [
  'Semester 1',
  'Semester 2',
  'Semester 3',
  'Semester 4',
  'Semester 5',
  'Semester 6',
  'Semester 7',
  'Semester 8',
  'Graduate / Alumni',
  'Faculty / Staff',
] as const;

export interface UserProfile {
  cms_id: string;
  email: string;
  full_name: string;
  department: string;
  semester: string;
  age: number;
  phone: string;
  role: 'student' | 'staff' | 'admin';
  created_at: string;
  updated_at: string;
}

export interface UserStats {
  totalOrders: number;
  totalSpentPkr: number;
  activeTickets: number;
}

export interface CampusEvent {
  id: string;
  code: string;
  title: string;
  category: EventCategory | string;
  venue: string;
  hall: string;
  event_date: string;
  event_time: string;
  fare_pkr: number;
  rows_count: number;
  seats_per_row: number;
  total_seats: number;
  organizer: string;
  description: string;
  student_discount_pct: number;
  early_bird_limit: number;
  early_bird_discount_pct: number;
  early_bird_remaining: number;
  is_featured: number;
  status: 'scheduled' | 'cancelled';
  booked_seats: number;
  locked_seats: number;
  available_seats: number;
  bookings_count: number;
}

export interface SeatSlot {
  code: string;
  position: 'Front' | 'Center' | 'Balcony' | 'Side';
  status: 'available' | 'booked' | 'locked_by_me' | 'locked_by_other';
}

export interface AttendeeFormEntry {
  seatNumber: string;
  fullName: string;
  cmsId: string;
  email: string;
  age: string;
  seatPreference: SeatPreference;
  contactPhone: string;
}

export interface PricingBreakdown {
  subtotalPkr: number;
  discountPct: number;
  discountPkr: number;
  discountLabel: string;
  serviceFeePkr: number;
  totalPkr: number;
}

export interface BookingSummary {
  booking_ref: string;
  booker_cms_id: string;
  booker_email: string;
  event_id: string;
  ticket_count: number;
  subtotal_pkr: number;
  discount_pkr: number;
  discount_label: string;
  service_fee_pkr: number;
  total_pkr: number;
  payment_method: string;
  payment_last4: string;
  transaction_id: string;
  payment_status: string;
  status: 'confirmed' | 'cancelled';
  created_at: string;
}

export interface IssuedTicket {
  ticket_code: string;
  booking_ref: string;
  event_id: string;
  passenger_cms_id: string;
  passenger_email: string;
  passenger_name: string;
  passenger_age: number;
  seat_number: string;
  seat_preference: string;
  contact_phone: string;
  qr_payload: string;
  qr_signature: string;
  qr_data_url?: string;
  checked_in: number;
  checked_in_at?: string | null;
  created_at?: string;
  transaction_id?: string;
  payment_method?: string;
  payment_last4?: string;
  payment_status?: string;
  booking_status?: 'confirmed' | 'cancelled';
  total_pkr?: number;
  event_code?: string;
  event_title?: string;
  event_category?: string;
  venue?: string;
  hall?: string;
  event_date?: string;
  event_time?: string;
  fare_pkr?: number;
  organizer?: string;
  event_status?: 'scheduled' | 'cancelled';
}

export interface EventSalesStats {
  eventId: string;
  title: string;
  capacity: number;
  seatsSold: number;
  checkedInCount: number;
  bookingsCount: number;
  grossPkr: number;
  totalDiscountPkr: number;
  netRevenuePkr: number;
  earlyBirdRemaining: number;
}

export type AppView =
  | 'events'
  | 'booking'
  | 'tickets'
  | 'profile'
  | 'verify'
  | 'admin'
  | 'auth';
