import type {
  BookingSummary,
  CampusEvent,
  EventSalesStats,
  IssuedTicket,
  PricingBreakdown,
  SeatSlot,
  UserProfile,
  UserStats,
} from '../types';

// Auth token kept strictly in JS memory (never localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  getAdminStatus() {
    return apiRequest<{ hasAdmin: boolean; passcodeConfigured: boolean }>('/api/auth/admin-status');
  },

  claimAdmin(passcode?: string) {
    return apiRequest<{ token: string; user: UserProfile; stats: UserStats }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ passcode: passcode || '' }),
    });
  },

  forgotPassword(email: string) {
    return apiRequest<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  register(payload: {
    cmsId: string;
    email: string;
    password: string;
    fullName: string;
    department: string;
    semester: string;
    age: number;
    phone: string;
  }) {
    return apiRequest<{ token: string; user: UserProfile; stats: UserStats }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  login(identifier: string, password: string) {
    return apiRequest<{ token: string; user: UserProfile; stats: UserStats }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ identifier, password }) }
    );
  },

  getMe() {
    return apiRequest<{ user: UserProfile; stats: UserStats }>('/api/auth/me');
  },

  updateProfile(payload: {
    fullName: string;
    department: string;
    semester: string;
    age: number;
    phone: string;
  }) {
    return apiRequest<{ user: UserProfile; stats: UserStats }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getEvents() {
    return apiRequest<{ events: CampusEvent[] }>('/api/events');
  },

  getEventSeats(eventId: string) {
    return apiRequest<{ event: CampusEvent; seats: SeatSlot[] }>(
      `/api/events/${encodeURIComponent(eventId)}/seats`
    );
  },

  acquireLocks(eventId: string, seats: string[]) {
    return apiRequest<{ lockedSeats: string[]; expiresAt: number }>('/api/locks', {
      method: 'POST',
      body: JSON.stringify({ eventId, seats }),
    });
  },

  releaseLocks(eventId: string) {
    return apiRequest<{ released: boolean }>(
      `/api/locks/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' }
    );
  },

  validatePassengers(
    eventId: string,
    passengers: Array<{
      fullName: string;
      cmsId: string;
      email: string;
      age: number;
      seatNumber: string;
      seatPreference: string;
      contactPhone: string;
    }>
  ) {
    return apiRequest<{
      valid: boolean;
      pricing: PricingBreakdown;
    }>('/api/bookings/validate-passengers', {
      method: 'POST',
      body: JSON.stringify({ eventId, passengers }),
    });
  },

  createPaymentIntent(
    eventId: string,
    passengers: Array<{
      fullName: string;
      cmsId: string;
      email: string;
      age: number;
      seatNumber: string;
      seatPreference: string;
      contactPhone: string;
    }>
  ) {
    return apiRequest<
      PricingBreakdown & {
        intentId: string;
        gatewayMode: string;
        currency: string;
        expiresAt: number;
      }
    >('/api/payments/intent', {
      method: 'POST',
      body: JSON.stringify({ eventId, passengers }),
    });
  },

  confirmPayment(payload: {
    intentId: string;
    paymentMethod: string;
    accountLast4: string;
    holderName: string;
    otpCode: string;
  }) {
    return apiRequest<{
      booking: BookingSummary;
      event: CampusEvent;
      tickets: IssuedTicket[];
    }>('/api/payments/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMyTickets() {
    return apiRequest<{ tickets: IssuedTicket[] }>('/api/bookings');
  },

  verifyTicket(codeOrPayload: string, markCheckedIn: boolean) {
    return apiRequest<{
      valid: boolean;
      signatureVerified: boolean;
      ticket: IssuedTicket;
    }>('/api/tickets/verify', {
      method: 'POST',
      body: JSON.stringify({ codeOrPayload, markCheckedIn }),
    });
  },

  // Admin endpoints
  createEvent(payload: {
    title: string;
    venue: string;
    dateTime: string;
    category: string;
    organizer: string;
    studentDiscountPct: number;
    earlyBirdLimit: number;
    earlyBirdDiscountPct: number;
    rowsCount: number;
    seatsPerRow: number;
    price: number;
  }) {
    return apiRequest<{ event: CampusEvent }>('/api/admin/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEvent(
    eventId: string,
    payload: {
      title: string;
      venue: string;
      eventDate: string;
      eventTime: string;
      category: string;
      organizer: string;
      farePkr: number;
      studentDiscountPct: number;
      earlyBirdLimit: number;
      earlyBirdDiscountPct: number;
    }
  ) {
    return apiRequest<{ event: CampusEvent }>(
      `/api/admin/events/${encodeURIComponent(eventId)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
  },

  cancelEvent(eventId: string) {
    return apiRequest<{ cancelled: boolean }>(
      `/api/admin/events/${encodeURIComponent(eventId)}/cancel`,
      { method: 'POST' }
    );
  },

  deleteEvent(eventId: string) {
    return apiRequest<{ deleted: boolean }>(
      `/api/admin/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' }
    );
  },

  getEventStats(eventId: string) {
    return apiRequest<{ stats: EventSalesStats }>(
      `/api/admin/events/${encodeURIComponent(eventId)}/stats`
    );
  },

  async downloadAttendanceCsv(eventId: string, filenameSlug: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (inMemoryAuthToken) {
      headers.Authorization = `Bearer ${inMemoryAuthToken}`;
    }
    const response = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/attendance.csv`, {
      headers,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data?.error || 'Unable to download attendance CSV.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${filenameSlug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  makeEntryStaff(email: string) {
    return apiRequest<{ message: string }>('/api/admin/staff', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
};
