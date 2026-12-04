import { useCallback, useEffect, useState } from 'react';
import { api, setAuthToken } from './api/client';
import { AdminView } from './components/AdminView';
import { AuthView } from './components/AuthView';
import { BookingFlow } from './components/BookingFlow';
import { GateVerifyView } from './components/GateVerifyView';
import { MyTicketsView } from './components/MyTicketsView';
import { Navbar } from './components/Navbar';
import { ProfileView } from './components/ProfileView';
import { ScheduleCatalog } from './components/ScheduleCatalog';
import type {
  AppView,
  CampusEvent,
  IssuedTicket,
  UserProfile,
  UserStats,
} from './types';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('events');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<UserStats>({
    totalOrders: 0,
    totalSpentPkr: 0,
    activeTickets: 0,
  });

  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<CampusEvent | null>(null);

  const [myTickets, setMyTickets] = useState<IssuedTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);

  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const fetchEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const res = await api.getEvents();
      setEvents(res.events);
    } catch {
      // Keep current events on transient fetch failure
    } finally {
      setEventsLoading(false);
    }
  }, []);

  const fetchMyTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const res = await api.getMyTickets();
      setMyTickets(res.tickets);
    } catch {
      setMyTickets([]);
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  const refreshProfileStats = useCallback(async () => {
    try {
      const res = await api.getMe();
      setUser(res.user);
      setStats(res.stats);
    } catch {
      // ignore if session expired
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeView]);

  const handleNavigate = (view: AppView) => {
    setAuthNotice(null);
    if ((view === 'tickets' || view === 'profile' || view === 'verify' || view === 'admin') && !user) {
      setAuthNotice('Please log in with your @iba-suk.edu.pk account to continue.');
      setActiveView('auth');
      return;
    }
    if (view === 'admin' && user?.role !== 'admin') {
      setActiveView('profile');
      return;
    }
    if (view === 'verify' && user?.role !== 'staff' && user?.role !== 'admin') {
      setActiveView('events');
      return;
    }
    if (view === 'tickets' && user) {
      fetchMyTickets();
    }
    setActiveView(view);
  };

  const handleSelectEvent = (ev: CampusEvent) => {
    setSelectedEvent(ev);
    if (!user) {
      setAuthNotice(`Log in with your @iba-suk.edu.pk account to choose seats for ${ev.title}.`);
      setActiveView('auth');
      return;
    }
    setActiveView('booking');
  };

  const handleAuthSuccess = (authedUser: UserProfile, authedStats: UserStats) => {
    setUser(authedUser);
    setStats(authedStats);
    setAuthNotice(null);
    fetchMyTickets();
    // Custom requirement #1: Immediately display the dedicated User Profile page on login or signup
    setActiveView('profile');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setStats({ totalOrders: 0, totalSpentPkr: 0, activeTickets: 0 });
    setMyTickets([]);
    setSelectedEvent(null);
    setActiveView('events');
  };

  const handleBookingCompleted = () => {
    fetchEvents();
    fetchMyTickets();
    refreshProfileStats();
  };

  return (
    <div className="siba-portal-canvas min-h-screen flex flex-col">
      <Navbar
        user={user}
        activeView={activeView}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {activeView === 'events' && (
          <ScheduleCatalog
            events={events}
            loading={eventsLoading}
            onSelectEvent={handleSelectEvent}
          />
        )}

        {activeView === 'auth' && (
          <AuthView notice={authNotice} onAuthSuccess={handleAuthSuccess} />
        )}

        {activeView === 'profile' && user && (
          <ProfileView
            user={user}
            stats={stats}
            onProfileUpdated={(u, s) => {
              setUser(u);
              setStats(s);
            }}
            onNavigate={handleNavigate}
          />
        )}

        {activeView === 'booking' && user && selectedEvent && (
          <BookingFlow
            event={selectedEvent}
            user={user}
            onBackToEvents={() => {
              fetchEvents();
              setActiveView('events');
            }}
            onBookingCompleted={handleBookingCompleted}
            onGoToWallet={() => {
              fetchMyTickets();
              setActiveView('tickets');
            }}
          />
        )}

        {activeView === 'tickets' && user && (
          <MyTicketsView
            tickets={myTickets}
            loading={ticketsLoading}
            onBrowseEvents={() => setActiveView('events')}
          />
        )}

        {activeView === 'verify' && user && (user.role === 'staff' || user.role === 'admin') && (
          <GateVerifyView />
        )}

        {activeView === 'admin' && user?.role === 'admin' && (
          <AdminView events={events} onEventsChanged={fetchEvents} />
        )}
      </main>
    </div>
  );
}
